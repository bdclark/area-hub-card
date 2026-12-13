import { css, html, LitElement } from "lit";

export class AreaHubCard extends LitElement {
  static override styles = css`
    .content {
      padding: 16px;
    }
  `;

  private areaId = "";

  setConfig(config: unknown): void {
    if (
      typeof config !== "object" ||
      config === null ||
      !("area" in config) ||
      typeof config.area !== "string" ||
      config.area.trim() === ""
    ) {
      throw new Error("Area Hub Card requires an area ID");
    }

    this.areaId = config.area;
    this.requestUpdate();
  }

  protected override render() {
    return html`
      <ha-card>
        <div class="content">Area Hub Card: ${this.areaId}</div>
      </ha-card>
    `;
  }
}

if (!customElements.get("area-hub-card")) {
  customElements.define("area-hub-card", AreaHubCard);
}
