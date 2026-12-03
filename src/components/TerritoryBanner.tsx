import { flagColor, YOU_FLAG, type Holder } from "../game/land";

/** A short title when you cross into someone's land, like a sign at the gate. */
export function TerritoryBanner({ holder, plot }: { holder: Holder; plot: string }) {
  let title: string;
  let sub: string;
  let color: string;
  switch (holder.kind) {
    case "you":
      title = "Your land";
      sub = `Plot ${plot} · build anything here`;
      color = flagColor(YOU_FLAG);
      break;
    case "neighbour":
      title = `${holder.owner.name}'s land`;
      sub = `Plot ${plot} · ${holder.owner.motto}`;
      color = flagColor(holder.owner.flag);
      break;
    case "commons":
      title = holder.name;
      sub = "Belongs to everyone";
      color = "#dcefff";
      break;
    case "wild":
      title = "Wild land";
      sub = `Plot ${plot} · nobody owns this yet`;
      color = "#fff6dc";
      break;
    default:
      title = "Open water";
      sub = "Keep your feet dry";
      color = "#9fe8ff";
  }
  return (
    <div className="territory-banner" role="status" style={{ ["--owner" as string]: color }}>
      <i aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <span>{sub}</span>
      </div>
    </div>
  );
}
