import { useEffect, useState } from "react";
import { getWorld, randomVisitor } from "../data/islandData";
import { zoomLevels } from "../world/space";
import { BrandMark, Icon, PixelAvatar } from "./Icons";
import { IslandView } from "./IslandView";

export interface Visitor {
  name: string;
  avatar: number;
  color: string;
}

interface WelcomeScreenProps {
  visitor: Visitor;
  onEnter: (visitor: Visitor) => void;
}

function welcomeCamera(w: number, h: number) {
  const wide = w > 860;
  const target = wide ? Math.min((w * 0.62) / 1020, (h - 60) / 700) : Math.min((w + 80) / 1020, (h * 0.55) / 700);
  const levels = zoomLevels();
  let zoom = levels[0];
  for (const z of levels) if (z <= target) zoom = z;
  const pan = wide ? { x: Math.round(w * 0.2), y: 10 } : { x: 0, y: Math.round(h * 0.24) };
  return { zoom, pan };
}

export function WelcomeScreen({ visitor: initial, onEnter }: WelcomeScreenProps) {
  const [cam, setCam] = useState(() => welcomeCamera(window.innerWidth, window.innerHeight));
  const [visitor, setVisitor] = useState(initial);
  const [objects] = useState(() => getWorld().objects);

  useEffect(() => {
    const onResize = () => setCam(welcomeCamera(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className="welcome-screen">
      <IslandView objects={objects} zoom={cam.zoom} pan={cam.pan} night className="welcome-island" />
      <div className="welcome-veil" aria-hidden="true" />

      <div className="welcome-copy">
        <p className="eyebrow">
          <BrandMark scale={2} />
          <span>Apps nobody asked for · 001</span>
        </p>
        <h1>
          Hey,
          <br />
          <span>stranger.</span>
        </h1>
        <p className="welcome-lede">
          Most of this island belongs to nobody.
          <br />
          Claim a little patch, then grow it one chunk at a time.
        </p>

        <div className="visitor-card px-dark">
          <span className="visitor-art">
            <PixelAvatar variant={visitor.avatar} color={visitor.color} scale={5} />
          </span>
          <div>
            <small>You&apos;ll arrive as</small>
            <strong>{visitor.name}</strong>
            <button className="text-button" onClick={() => setVisitor(randomVisitor())}>
              Someone else
            </button>
          </div>
        </div>

        <button className="px-btn primary big" onClick={() => onEnter(visitor)}>
          <span>Enter the island</span>
          <Icon name="arrow" size={16} />
        </button>
        <p className="welcome-foot">
          A small shared world by <strong>AMIGOS.</strong>
        </p>
      </div>
    </div>
  );
}
