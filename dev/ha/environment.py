"""Own one disposable HA environment and its private, temporary session state."""

import json
import os
import secrets
import shutil
import subprocess
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import yaml
from fixtures import DIRECTORY, initialize
from ha_testcontainer import HATestContainer
from processes import consume
from testcontainers.core.exceptions import ContainerStartException
from versions import IMAGE_REPOSITORY, VERSIONS, validate_version

ROOT = DIRECTORY.parents[1]
LABEL = "area-hub-card.harness"


def disable_reaper():
    """Leave cleanup to this harness unless the caller chose otherwise.

    testcontainers starts a Ryuk reaper container before the first container
    of a process, and on Docker Desktop its port lookup fails intermittently
    ("Port mapping ... is not available") before HA even starts. The harness
    already stops, verifies, and reports its own container on every exit it
    can handle; Ryuk only adds cleanup after a hard kill, which
    `warn_leftovers` reports on the next run instead.
    """
    os.environ.setdefault("TESTCONTAINERS_RYUK_DISABLED", "true")


def warn_leftovers():
    """Report harness containers already present, without removing them.

    One may belong to a run still in progress, such as a parallel run against
    another HA version, so removing them here could break that run.
    """
    try:
        found = subprocess.check_output(
            [
                "docker",
                "container",
                "ls",
                "--all",
                "--filter",
                f"label={LABEL}=true",
                "--format",
                '{{.ID}}  {{.Status}}  {{.Label "area-hub-card.mode"}}',
            ],
            text=True,
        ).strip()
    except Exception:
        # Only advice; the run itself reports any real Docker problem.
        return
    if not found:
        return
    print(
        "Warning: harness containers from another run are present. If no other "
        "run is in progress, remove them with:\n"
        f"  docker rm -f $(docker ps -aq --filter label={LABEL}=true)\n"
        + "\n".join(f"  {line}" for line in found.splitlines()),
        flush=True,
    )


def describe(error):
    """The error as one bounded line for the report, so a failure says why."""
    text = f"{type(error).__name__}: {error}".strip().rstrip(":")
    return text if len(text) <= 500 else text[:497] + "..."


@dataclass(frozen=True)
class Session:
    descriptor: Path
    url: str
    output: Path


def prepare(config):
    shutil.copyfile(DIRECTORY / "configuration.yaml", config / "configuration.yaml")
    www = config / "www"
    shutil.copytree(DIRECTORY / "www", www, ignore=shutil.ignore_patterns("*.js"))
    version = VERSIONS["custom_card_features"]
    url = f"https://raw.githubusercontent.com/Nerwyn/custom-card-features/{version}/dist/custom-card-features.min.js"
    with urlopen(url, timeout=60) as response:
        content = response.read()
    if not content:
        raise RuntimeError("Downloaded Custom Card Features resource was empty")
    (www / "custom-card-features.min.js").write_bytes(content)
    version = VERSIONS["material_you_theme"]
    url = f"https://raw.githubusercontent.com/Nerwyn/material-you-theme/{version}/themes/material_you.yaml"
    with urlopen(url, timeout=60) as response:
        themes = yaml.safe_load(response.read())
    if not isinstance(themes, dict) or not isinstance(themes.get("Material You"), dict):
        raise RuntimeError("Downloaded Material You theme was empty or invalid")
    # Embed the release in the disposable config, leaving the tracked fixture
    # YAML readable by both HA and the seeding code's standard YAML loader.
    configuration = config / "configuration.yaml"
    with configuration.open("a") as output:
        output.write("\n" + yaml.safe_dump({"frontend": {"themes": themes}}))


def remove_temporary(temporary, version):
    try:
        temporary.cleanup()
    except PermissionError:
        # Linux bind mounts can contain root-owned HA directories. Reclaim only
        # this run's private temporary tree, including after failed HA startup.
        subprocess.run(
            [
                "docker",
                "run",
                "--rm",
                "--network=none",
                f"--label={LABEL}=true",
                "--volume",
                f"{temporary.name}:/cleanup",
                "--entrypoint",
                "/bin/sh",
                f"ghcr.io/home-assistant/home-assistant:{version}",
                "-c",
                f"chown -R {os.getuid()}:{os.getgid()} /cleanup",
            ],
            check=True,
        )
        temporary.cleanup()


@contextmanager
def environment(mode, version):
    output = ROOT / "test-results/ha" / f"{mode}-{uuid.uuid4().hex[:8]}"
    output.mkdir(parents=True)
    summary = {
        "mode": mode,
        "ha_tag": version,
        "ha_image": f"{IMAGE_REPOSITORY}:{version}",
        "ha_version": None,
        "image_id": None,
        "image_digest": None,
        "state": "starting",
        "container_removed": True,
        "temporary_files_removed": True,
    }
    temporary = None
    ha = None

    def report():
        (output / "lifecycle.json").write_text(json.dumps(summary, indent=2) + "\n")

    report()
    print(f"Lifecycle report: {output / 'lifecycle.json'}", flush=True)
    try:
        if not os.environ.get("DOCKER_HOST"):
            os.environ["DOCKER_HOST"] = subprocess.check_output(
                [
                    "docker",
                    "context",
                    "inspect",
                    "--format",
                    "{{.Endpoints.docker.Host}}",
                ],
                text=True,
            ).strip()
        disable_reaper()
        warn_leftovers()
        if version == "stable":
            print("Pulling the latest stable Home Assistant image", flush=True)
            consume(["docker", "pull", f"{IMAGE_REPOSITORY}:stable"], ROOT)
        temporary = TemporaryDirectory(prefix=f"area-hub-{mode}-")
        summary["temporary_files_removed"] = False
        directory = Path(temporary.name)
        config = directory / "config"
        config.mkdir()
        prepare(config)
        print(
            "Building the production artifact in the private session directory",
            flush=True,
        )
        consume(
            [
                "node",
                "--experimental-strip-types",
                "dev/ha/build.ts",
                str(directory / "build"),
                str(config / "www"),
            ],
            ROOT,
        )
        ha = HATestContainer(
            version=version,
            config_path=config,
            username="harness-admin",
            password=secrets.token_urlsafe(24),
        )
        # The fluent helper accepts only a host port. Docker's binding tuple
        # confines the randomly allocated port to loopback as well.
        ha.ports["8123"] = ("127.0.0.1", None)
        ha.with_kwargs(labels={LABEL: "true", "area-hub-card.mode": mode})
        print(f"Starting disposable Home Assistant {version}", flush=True)
        with ha:
            summary.update(
                container_removed=False, container_id=ha.get_wrapped_container().id
            )
            try:
                # Read provenance from the running container, not the mutable tag.
                image = ha.get_wrapped_container().image
                summary["image_id"] = image.id
                summary["image_digest"] = next(
                    (
                        digest
                        for digest in image.attrs.get("RepoDigests", [])
                        if digest.startswith(f"{IMAGE_REPOSITORY}@sha256:")
                    ),
                    None,
                )
                response = ha.api("GET", "config")
                response.raise_for_status()
                configuration = response.json()
                summary["ha_version"] = (
                    configuration.get("version")
                    if isinstance(configuration, dict)
                    else None
                )
                report()
                actual_version = validate_version(version, summary["ha_version"])
                if not summary["image_digest"]:
                    raise RuntimeError(
                        "The running HA image has no registry digest; pull the official image before retrying"
                    )
                print(
                    f"Running Home Assistant {actual_version} ({summary['image_digest']})",
                    flush=True,
                )
                print(
                    "Initializing settings, all registries, helper states, and dashboards",
                    flush=True,
                )
                session = initialize(ha, actual_version)
                # HA 2026.5 enables service workers on literal localhost/HTTPS.
                # Numeric loopback avoids activation reloads without Playwright's
                # registration stub, which resolves to undefined and breaks HA.
                session["url"] = f"http://127.0.0.1:{ha.get_exposed_port(8123)}"
                session.update(
                    resourceDirectory=str(config / "www"),
                    buildDirectory=str(directory / "build"),
                )
                descriptor = directory / "session.json"
                descriptor.touch(mode=0o600)
                descriptor.write_text(json.dumps(session))
                summary.update(
                    state="ready", url=session["url"], session_file=str(descriptor)
                )
                report()
                yield Session(descriptor=descriptor, url=session["url"], output=output)
                summary["state"] = "completed"
            except BaseException:
                try:
                    stdout, stderr = ha.get_logs()
                    (output / "home-assistant.log").write_bytes(stdout + stderr)
                except Exception as error:
                    summary["log_error"] = str(error)
                raise
    except (KeyboardInterrupt, SystemExit) as error:
        summary.update(state="interrupted", error=describe(error))
        raise
    except Exception as error:
        summary.update(state="failed", error=describe(error))
        raise
    finally:
        cleanup_errors = []
        try:
            wrapped = ha.get_wrapped_container() if ha is not None else None
        except ContainerStartException:
            wrapped = None
        if wrapped is not None:
            summary["container_id"] = wrapped.id
            try:
                remaining = subprocess.check_output(
                    [
                        "docker",
                        "container",
                        "ls",
                        "--all",
                        "--quiet",
                        "--filter",
                        f"id={wrapped.id}",
                    ],
                    text=True,
                ).strip()
                summary["container_removed"] = not remaining
            except Exception as error:
                summary["container_removed"] = False
                cleanup_errors.append(str(error))
        if temporary is not None:
            try:
                remove_temporary(temporary, version)
            except Exception as error:
                cleanup_errors.append(str(error))
            summary["temporary_files_removed"] = not Path(temporary.name).exists()
        if cleanup_errors:
            summary["cleanup_errors"] = cleanup_errors
        clean = (
            summary["container_removed"]
            and summary["temporary_files_removed"]
            and not cleanup_errors
        )
        if not clean:
            summary["state"] = "cleanup_failed"
        report()
        print(
            f"Cleanup: container removed={summary['container_removed']}, temporary files removed={summary['temporary_files_removed']}",
            flush=True,
        )
        if not clean:
            raise RuntimeError(
                f"Incomplete harness cleanup; see {output / 'lifecycle.json'}"
            )
