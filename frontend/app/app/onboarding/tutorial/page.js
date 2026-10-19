export const metadata = { title: "Onboarding Tutorial" };

export default function OnboardingTutorialPage() {
  return (
    <main>
      <h1>Onboarding Tutorial</h1>
      <p>For first-time builders: Bean cheers you on, then three steps walk you through setting up your coding environment, picking a project and creating it.</p>

      <button type="button">Continue</button>

      <h2>Step 1</h2>
      <p>Set up your coding environment! Install an IDE (recommended) and set up Hackatime (required) before continuing.</p>
      <a href="https://code.visualstudio.com/docs/setup/setup-overview">Setup VS Code</a>
      <button type="button">Link Hackatime</button>
      <a href="https://hackatime.hackclub.com/my/wakatime_setup">Hackatime Setup</a>
      <button type="button">Continue</button>

      <h2>Step 2</h2>
      <p>Pick a project you want to work on! Try one of the recommended tutorials, then continue once you know what you want to make.</p>
      <a href="https://guides.horizons.hackclub.com/guides/website-guide/">Make your first personal website</a>
      <a href="https://guides.horizons.hackclub.com/guides/godot-guide/">Create your first platformer game</a>
      <a href="https://guides.horizons.hackclub.com/guides/git-guide/">Learn how to set up git</a>
      <button type="button">Continue</button>

      <h2>Step 3</h2>
      <p>Create your project! Enter a title, description and optional screenshot. You don&apos;t need a completed project, just an idea, and you can change all of this later.</p>
      <button type="button">Upload screenshot</button>
      <button type="button">Create project</button>
    </main>
  );
}
