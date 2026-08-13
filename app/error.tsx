"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="page-shell"><article className="editorial-copy" style={{ marginTop: "20vh" }}><span className="eyebrow">Temporary interference</span><h1>Music can continue.</h1><button className="quiet-button" onClick={reset}>Reconnect</button></article></main>;
}
