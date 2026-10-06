import Image from "next/image";
import RsvpForm from "./RsvpForm";

export default function Home() {
  return (
    <main>
      <section className="stage">
        <Image
          src="/taiyaki-hero.webp"
          alt="Two kids on a grassy hill under a big blue sky, with the Taiyaki Hack Club logo in the clouds"
          fill
          priority
          unoptimized
          sizes="100vw"
          className="stageImg"
        />
        <h1 className="sr-only">Taiyaki by Hack Club</h1>

        <RsvpForm />

        <div className="boxPsst" aria-hidden="true" />
        <div className="boxAge" aria-hidden="true" />
        <p className="psst">psst! wanna star in our reality show?</p>
        <p className="headline">gamedev for sixty hours &amp; we&apos;ll take ya to tokyo :D</p>
        <p className="age">for teens 13-18 that wanna build, break, &amp; make</p>
      </section>
    </main>
  );
}
