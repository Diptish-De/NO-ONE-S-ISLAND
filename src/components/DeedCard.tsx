import {
  flagColor,
  formatTime,
  plotName,
  YOU_FLAG,
  type ChunkInfo,
  type ClaimPlan,
  type Cost,
  type Holder,
  type Resources,
} from "../game/land";
import { Icon, PixelAvatar, PixelObject } from "./Icons";

export function CostChips({ cost, res }: { cost: Cost; res: Resources }) {
  const chip = (type: string, need: number, have: number, label: string) =>
    need > 0 && (
      <span className={`cost-chip ${have >= need ? "ok" : "short"}`} title={`${label}: you have ${have}`}>
        <PixelObject type={type} scale={2} />
        <b>{need}</b>
      </span>
    );
  return (
    <div className="cost-chips">
      {chip("icon_wood", cost.wood, res.wood, "Wood")}
      {chip("icon_stone", cost.stone, res.stone, "Stone")}
      {chip("icon_shell", cost.shells, res.shells, "Shells")}
      <span className="cost-chip time" title="Survey time">
        <Icon name="clock" size={14} />
        <b>{formatTime(cost.ms)}</b>
      </span>
    </div>
  );
}

interface DeedCardProps {
  chunk: string;
  holder: Holder;
  plan: ClaimPlan | null;
  res: Resources;
  info: ChunkInfo;
  counts: { trees: number; rocks: number; built: number };
  ownerChunks: number;
  you: { name: string; avatar: number; color: string };
  surveying: boolean;
  onClaim: () => void;
  onWalk: () => void;
  onClose: () => void;
}

/** Details of one chunk: who holds it, what's on it, and whether you can claim it. */
export function DeedCard({
  chunk,
  holder,
  plan,
  res,
  info,
  counts,
  ownerChunks,
  you,
  surveying,
  onClaim,
  onWalk,
  onClose,
}: DeedCardProps) {
  let title = "Open sea";
  let copy = "Nothing but water. If it touches your land, you can raise it from the sea once you reach level 3.";
  let color = "#9fe8ff";
  let art = <PixelObject type="buoy" scale={4} />;

  if (holder.kind === "you") {
    title = "Your land";
    copy = "Build anything you like here. Gather freely, too.";
    color = flagColor(YOU_FLAG);
    art = <PixelAvatar variant={you.avatar} color={you.color} scale={5} />;
  } else if (holder.kind === "neighbour") {
    title = `${holder.owner.name}'s land`;
    copy = `“${holder.owner.motto}”`;
    color = flagColor(holder.owner.flag);
    art = <PixelAvatar variant={holder.owner.avatar} color={holder.owner.shirt} scale={5} />;
  } else if (holder.kind === "commons") {
    title = holder.name;
    copy = "Belongs to everyone. Nobody can claim it or build on it, and that's the point.";
    color = "#dcefff";
    art = <PixelObject type="fountain" scale={3} />;
  } else if (holder.kind === "wild") {
    title = "Wild land";
    copy = "Nobody owns this yet. Anyone can gather here, until someone plants a flag.";
    color = "#fff6dc";
    art = <PixelObject type={info.sand > info.grass ? "palm" : "oak"} scale={3} />;
  }

  const ground = [
    info.grass + info.hill > 0.05 && `Grass ${Math.round((info.grass + info.hill) * 100)}%`,
    info.sand > 0.05 && `Sand ${Math.round(info.sand * 100)}%`,
    info.land < 0.95 && `Water ${Math.round((1 - info.land) * 100)}%`,
  ].filter(Boolean);

  const needsWalk = plan?.reqs.some((r) => !r.ok && /standing|in it|shore/i.test(r.label));

  return (
    <aside className="deed-card px-panel" aria-label={`Plot ${plotName(chunk)}`} style={{ ["--owner" as string]: color }}>
      <button className="px-btn icon-only small inspector-close" onClick={onClose} aria-label="Close">
        <Icon name="close" size={14} />
      </button>

      <div className="deed-art">{art}</div>

      <p className="eyebrow">Plot {plotName(chunk)}</p>
      <h2>{title}</h2>
      <p className="deed-copy">{copy}</p>

      <dl className="inspector-meta">
        <div>
          <dt>Ground</dt>
          <dd>{ground.join(" · ") || "Water"}</dd>
        </div>
        <div>
          <dt>{holder.kind === "neighbour" || holder.kind === "you" ? "Holds" : "To gather"}</dt>
          <dd>
            {holder.kind === "neighbour" || holder.kind === "you"
              ? `${ownerChunks} chunk${ownerChunks === 1 ? "" : "s"}`
              : `${counts.trees} trees · ${counts.rocks} rocks`}
          </dd>
        </div>
        {holder.kind === "neighbour" && (
          <div>
            <dt>Since</dt>
            <dd>{holder.owner.since}</dd>
          </div>
        )}
        {(holder.kind === "you" || holder.kind === "neighbour") && (
          <div>
            <dt>Built here</dt>
            <dd>{counts.built}</dd>
          </div>
        )}
      </dl>

      {surveying && <p className="deed-note">Your surveyor is marking this chunk out right now.</p>}

      {plan?.mode && !surveying && (
        <div className="deed-claim">
          {plan.cost ? (
            <CostChips cost={plan.cost} res={res} />
          ) : (
            <p className="deed-free">
              <Icon name="flag" size={14} /> Your first chunk is free
            </p>
          )}
          <ul className="reqs">
            {plan.reqs.map((r) => (
              <li key={r.label} className={r.ok ? "ok" : "no"}>
                <Icon name={r.ok ? "check" : "close"} size={10} />
                {r.label}
              </li>
            ))}
            {plan.cost && (
              <li className={plan.affordable ? "ok" : "no"}>
                <Icon name={plan.affordable ? "check" : "close"} size={10} />
                Enough supplies
              </li>
            )}
          </ul>
          <div className="deed-actions">
            <button className="px-btn primary" disabled={!plan.ok} onClick={onClaim}>
              <Icon name="flag" size={14} />
              <span>{plan.mode === "first" ? "Plant your flag" : plan.mode === "sea" ? "Raise from the sea" : "Start survey"}</span>
            </button>
            {needsWalk && (
              <button className="px-btn" onClick={onWalk}>
                <Icon name="walk" size={14} />
                <span>Walk there</span>
              </button>
            )}
          </div>
        </div>
      )}

      {holder.kind === "sea" && !plan?.mode && plan && plan.reqs.length > 0 && (
        <p className="deed-note">{plan.reqs[0].label}.</p>
      )}
    </aside>
  );
}
