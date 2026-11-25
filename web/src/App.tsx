const steps = ['1. Bring in your music', '2. Play along', '3. See what to fix']

function App() {
  return (
    <>
      <header className="app-header">
        <img className="logo" src="/favicon.svg" alt="" />
        <span className="wordmark">Murora</span>
      </header>

      <main className="app-main">
        <section className="hero">
          <h1>
            Practise with a friend <span>who listens.</span>
          </h1>
          <p>Murora listens as you play and shows you what to improve.</p>
          <button type="button" className="button" disabled>
            Open sheet music (coming soon)
          </button>
        </section>

        <ol className="steps">
          {steps.map((step) => (
            <li key={step}>
              <h2>{step}</h2>
            </li>
          ))}
        </ol>
      </main>
    </>
  )
}

export default App
