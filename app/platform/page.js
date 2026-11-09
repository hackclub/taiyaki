import Nav from "./Nav";

// placeholder until there's auth + a real user
const user = { name: "NAME", balance: 0 };
const question = "question of the day?";

export default function PlatformHome() {
  return (
    <main className="scene">
      <header className="greeting">
        <p className="hi">hi</p>
        <h1 className="name">
          {user.name}!<span className="smile" aria-hidden="true">:)</span>
        </h1>
      </header>

      <form className="qotd">
        <label htmlFor="qotd">{question}</label>
        <input id="qotd" name="answer" autoComplete="off" placeholder="your answer..." />
      </form>

      <Nav balance={user.balance} />
    </main>
  );
}
