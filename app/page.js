import { preload } from "react-dom";
import Parallax from "./Parallax";
import RsvpForm from "./RsvpForm";

export default function Home() {
  preload("/hero/sky.webp", { as: "image" });
  preload("/hero/ground.webp", { as: "image" });
  preload("/hero/logo.webp", { as: "image" });

  return (
    <main>
      <section className="stage">
        <Parallax />
        <div
          className="frame"
          role="img"
          aria-label="Two kids on a grassy hill under a big blue sky, with the Taiyaki Hack Club logo in the clouds"
        >
          <div className="layer sky" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hero/logo.webp" alt="" className="logo" />
          <div className="layer ground" />
        </div>

        <div className="frame">
          <h1 className="sr-only">Taiyaki by Hack Club</h1>

          <RsvpForm />

          <div className="boxPsst" aria-hidden="true" />
          <div className="boxAge" aria-hidden="true" />
          <p className="psst">psst! wanna star in our reality show?</p>
          <p className="headline">gamedev for sixty hours &amp; we&apos;ll take ya to tokyo :D</p>
          <p className="age">for teens 13-18 that wanna build, break, &amp; make</p>
        </div>
      </section>
    </main>
  );
}
