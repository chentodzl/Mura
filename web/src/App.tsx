const steps = [
  {
    title: '1. Bring in your music',
    text: 'Open a MusicXML file. PDFs and photos come later.',
  },
  {
    title: '2. Play along',
    text: 'The metronome counts you in while Murora listens.',
  },
  {
    title: '3. See what to fix',
    text: 'Wrong notes, sharp or flat, rushing or dragging.',
  },
]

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
          <p>Murora listens as you play and shows you what to work on.</p>
          <button type="button" className="button" disabled>
            Open sheet music (coming soon)
          </button>
        </section>

        <ol className="steps">
          {steps.map((step) => (
            <li key={step.title}>
              <h2>{step.title}</h2>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
    </>
  )
}

export default App
