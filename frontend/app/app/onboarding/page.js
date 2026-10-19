import Link from "next/link";

export const metadata = { title: "Onboarding" };

export default function OnboardingPage() {
  return (
    <main>
      <h1>Onboarding</h1>
      <p>A guided intro from the ferretlings, Bean and Jelly: click through the introduction to Horizons, choose which event you want to go to and, if you don&apos;t have a project yet, set up Hackatime and create your first project.</p>

      <button type="button">Continue</button>

      <h2>Choose which event you want to go to</h2>
      <p>Pick one of the open Horizons events, shown with its location and dates, or decide later. You can change which event you want to go to later!</p>
      <button type="button">Select event</button>
      <button type="button">Choose later</button>
      <button type="button">Continue</button>

      <h2>Have you built a project before?</h2>
      <p>Only asked if you don&apos;t have any projects yet.</p>
      <button type="button">Yes!</button>
      <Link href="/app/onboarding/tutorial">No, this is my first time.</Link>

      <h2>Set up Hackatime</h2>
      <p>Make sure to set up the Hackatime extension and link your account before continuing.</p>
      <button type="button">Link Hackatime</button>
      <a href="https://hackatime.hackclub.com/my/wakatime_setup">Hackatime Setup</a>
      <button type="button">Continue</button>

      <h2>Create Your Project</h2>
      <p>Enter a title, description and optional screenshot for an existing project or the idea for a new one. It doesn&apos;t have to be final; you can change all of this later.</p>
      <button type="button">Upload screenshot</button>
      <button type="button">Create project</button>
    </main>
  );
}
