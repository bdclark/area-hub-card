"""Seed the tracked HA fixtures and editable dashboards through public APIs."""

import json
import time
from contextlib import closing
from pathlib import Path

import websocket
import yaml

DIRECTORY = Path(__file__).resolve().parent

# The lock and leak fixtures stay outside Kitchen so the card's area counts,
# alerts, and sensor summaries are unchanged by them.
OUTSIDE_AREA = {"lock.harness_lock", "binary_sensor.harness_leak"}


def load_yaml(path):
    return yaml.safe_load(path.read_text())


def wait_for(predicate, description, timeout=60):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        result = predicate()
        if result:
            return result
        time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {description}")


class Commands:
    """Keep HA protocol handling local instead of calling library-private methods."""

    def __init__(self, socket):
        self.socket = socket
        self.identifier = 0

    def call(self, command, **fields):
        self.identifier += 1
        self.socket.send(json.dumps({"id": self.identifier, "type": command, **fields}))
        while True:
            message = json.loads(self.socket.recv())
            if message.get("id") != self.identifier:
                continue
            if not message.get("success"):
                raise RuntimeError(
                    f"HA command {command} failed: {message.get('error')}"
                )
            return message.get("result")


def ensure_entry(commands, registry, name, identifier):
    entries = commands.call(f"config/{registry}_registry/list")
    key = f"{registry}_id"
    entry = next((item for item in entries if item[key] == identifier), None)
    if entry is None:
        entry = commands.call(f"config/{registry}_registry/create", name=name)
    # Dashboard YAML and the verification panel deliberately use stable fixture
    # IDs. Check the API result rather than assuming onboarding supplied them.
    if entry[key] != identifier:
        raise RuntimeError(f"Expected {registry} ID {identifier}, got {entry[key]}")
    return entry[key]


def seed(ha, commands, configuration):
    for name, identifier in [
        ("Kitchen", "kitchen"),
        ("Living Room", "living_room"),
        ("Bedroom", "bedroom"),
    ]:
        ensure_entry(commands, "area", name, identifier)
    label = ensure_entry(commands, "label", "Lighting switch", "lighting_switch")
    required = {
        entity["unique_id"]: f"{domain}.{entity['unique_id'].removeprefix('area_hub_')}"
        for group in configuration["template"]
        for domain, definitions in group.items()
        for entity in definitions
    }

    def registered():
        found = {
            entry["unique_id"]: entry["entity_id"]
            for entry in commands.call("config/entity_registry/list")
            if entry["unique_id"] in required
        }
        return found if found.keys() == required.keys() else None

    entities = wait_for(registered, "all registered template entities")
    for unique_id, entity_id in entities.items():
        desired = required[unique_id]
        fields = {"new_entity_id": desired} if entity_id != desired else {}
        commands.call(
            "config/entity_registry/update",
            entity_id=entity_id,
            **fields,
            area_id=None if desired in OUTSIDE_AREA else "kitchen",
            icon="mdi:star"
            if desired == "binary_sensor.harness_registry_motion"
            else None,
            labels=[label] if desired == "switch.harness_switch" else [],
        )
    actual = {
        entry["unique_id"]: entry
        for entry in commands.call("config/entity_registry/list")
        if entry["unique_id"] in required
    }
    for unique_id, desired in required.items():
        entry = actual.get(unique_id, {})
        expected_labels = [label] if desired == "switch.harness_switch" else []
        expected_icon = (
            "mdi:star" if desired == "binary_sensor.harness_registry_motion" else None
        )
        if (
            entry.get("entity_id") != desired
            or entry.get("area_id") != (None if desired in OUTSIDE_AREA else "kitchen")
            or entry.get("labels") != expected_labels
            or entry.get("icon") != expected_icon
        ):
            raise RuntimeError(f"Could not establish fixture entity {desired}")
    # Keep the two temperature inputs available for the averaging fixtures.
    commands.call(
        "config/area_registry/update",
        area_id="kitchen",
        temperature_entity_id=None,
        humidity_entity_id=None,
    )
    initial = {
        f"input_select.{name}": definition["initial"]
        for name, definition in configuration["input_select"].items()
    }
    for name, definition in configuration["input_boolean"].items():
        entity_id = f"input_boolean.{name}"
        state = "on" if definition.get("initial", False) else "off"
        initial[entity_id] = state
        ha.api(
            "POST",
            f"services/input_boolean/turn_{state}",
            json={"entity_id": entity_id},
        ).raise_for_status()
    for name, definition in configuration["input_number"].items():
        entity_id = f"input_number.{name}"
        value = definition["initial"]
        initial[entity_id] = value
        ha.api(
            "POST",
            "services/input_number/set_value",
            json={"entity_id": entity_id, "value": value},
        ).raise_for_status()

    def states_ready():
        response = ha.api("GET", "states")
        response.raise_for_status()
        states = {state["entity_id"]: state["state"] for state in response.json()}
        for entity_id, value in initial.items():
            actual = states.get(entity_id)
            if isinstance(value, str):
                if actual != value:
                    return False
            elif actual in {None, "unknown", "unavailable"} or float(actual) != value:
                return False
        return all(
            states.get(entity_id) not in {None, "unknown", "unavailable"}
            for entity_id in required.values()
        )

    wait_for(states_ready, "fixture states")
    return {"area": "kitchen", "label": label, "entities": required}


def initialize(ha, version):
    def running():
        response = ha.api("GET", "config")
        response.raise_for_status()
        return response.json().get("state") == "RUNNING"

    wait_for(running, "HA startup")
    onboarding = ha.api("GET", "onboarding")
    if onboarding.status_code != 404:
        onboarding.raise_for_status()
        if not all(step.get("done") for step in onboarding.json()):
            raise RuntimeError("HA onboarding is incomplete")
    with closing(
        websocket.create_connection(
            ha.get_url().replace("http://", "ws://") + "/api/websocket", timeout=30
        )
    ) as socket:
        if json.loads(socket.recv()).get("type") != "auth_required":
            raise RuntimeError("Unexpected HA websocket greeting")
        socket.send(json.dumps({"type": "auth", "access_token": ha.get_token()}))
        if json.loads(socket.recv()).get("type") != "auth_ok":
            raise RuntimeError("HA websocket authentication failed")
        commands = Commands(socket)
        themes = commands.call("frontend/get_themes")["themes"]
        if "Material You" not in themes:
            raise RuntimeError("Material You theme did not load")
        commands.call("config/core/update", country="US", language="en", currency="USD")
        config = commands.call("get_config")
        expected = {
            "version": version,
            "country": "US",
            "time_zone": "America/New_York",
            "latitude": 0,
            "longitude": 0,
            "language": "en",
        }
        if (
            any(config.get(key) != value for key, value in expected.items())
            or config["unit_system"]["temperature"] != "°C"
        ):
            raise RuntimeError(
                "HA core settings do not match the harness configuration"
            )
        configuration = load_yaml(DIRECTORY / "configuration.yaml")
        fixture = seed(ha, commands, configuration)
        if seed(ha, commands, configuration) != fixture:
            raise RuntimeError("Fixture seeding is not idempotent")
        dashboards = commands.call("lovelace/dashboards/list")
        for name, title, icon in [
            ("lab", "Area Hub Lab", "mdi:flask-outline"),
            ("editor", "Editor playground", "mdi:pencil"),
        ]:
            path = f"area-hub-{name}"
            if not any(item["url_path"] == path for item in dashboards):
                commands.call(
                    "lovelace/dashboards/create",
                    url_path=path,
                    title=title,
                    icon=icon,
                    mode="storage",
                    require_admin=True,
                    show_in_sidebar=True,
                )
            commands.call(
                "lovelace/config/save",
                url_path=path,
                config=load_yaml(DIRECTORY / f"dashboards/{name}.yaml"),
            )
        return {
            "url": ha.get_url(),
            "token": ha.get_token(),
            "dashboard": "area-hub-editor",
            "lab": "area-hub-lab",
            "editorConfig": load_yaml(DIRECTORY / "dashboards/editor.yaml"),
            **fixture,
        }
