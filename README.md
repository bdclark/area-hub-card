# Area Hub Card

Area Hub Card is a compact Home Assistant dashboard card for one area. Use it as
a room link, show readings such as temperature and humidity, and add an alert
badge or controls for devices in that room. You can configure the card in the
visual editor or in YAML.

## Installation

Requires Home Assistant **2026.5.0** or newer.

### Marketplace or HACS

Custom repository installation and release downloads become available with the
first GitHub release. To try the card before then,
[build it locally](CONTRIBUTING.md#build-from-source) and use the manual steps below.

1. Add [`bdclark/area-hub-card`](https://github.com/bdclark/area-hub-card) as a
   custom **Dashboard** repository.
   - **Home Assistant 2026.11 and newer.** Open **Settings → Marketplace → Add
     from link** and enter the GitHub repository URL. Connect GitHub if prompted.
   - **Home Assistant 2026.5–2026.10.** Open **HACS → ⋮ → Custom repositories**,
     enter the same URL, and choose **Dashboard**.
2. Open **Area Hub Card** in Marketplace or HACS and install it.
3. If you previously added a development or manual copy as a dashboard resource,
   remove that resource to avoid loading the card twice. Reload your browser.

Install later updates from Marketplace or HACS, then reload your browser.

### Manual installation

1. Download `area-hub-card.js` from [GitHub Releases](https://github.com/bdclark/area-hub-card/releases)
   or [build it locally](CONTRIBUTING.md#build-from-source).
2. Copy the file to `www/area-hub-card.js` in your Home Assistant configuration
   directory.
3. Add `/local/area-hub-card.js` to your dashboard resources as a **JavaScript
   module**, then reload your browser.

To update a manual installation, replace the file and reload the browser. If the
old bundle is cached, add or change a version query string on the resource URL,
such as `/local/area-hub-card.js?v=2`.

## Add your first card

Edit a dashboard, choose **Add card → Area Hub Card**, and select an area.
To use it as a room link, set **Card tap action** to **Navigate** and choose the
view for that room. You can configure a separate action for the icon.

For a minimal YAML card, replace `kitchen` with your Home Assistant area ID.

```yaml
type: custom:area-hub-card
area: kitchen
```

The card uses the area's name and icon by default and shows temperature and
humidity when readings are available. See the [configuration guide](docs/configuration.md)
for actions, alerts, Area Controls, custom features, and styling examples.

To add a compact row of indicators and chips for single entities or templates,
such as a leak alert or the number of open windows, use the **Area Hub Status**
feature that ships in the same file. See [Area Hub Status
feature](docs/configuration.md#area-hub-status-feature).

## Help and contributions

[Open a GitHub issue](https://github.com/bdclark/area-hub-card/issues) to report a
problem. Include the Home Assistant and Area Hub Card versions, the relevant card
YAML, and steps to reproduce it.

See [Contributing](CONTRIBUTING.md) for local development and testing.
