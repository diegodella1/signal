import Link from "next/link";

export default function NotFound() {
  return <main className="page-shell"><nav className="page-nav"><Link className="wordmark" href="/">SIGNAL</Link></nav><article className="editorial-copy" style={{ marginTop: "20vh" }}><span className="eyebrow">404 · Off frequency</span><h1>This signal has faded.</h1><Link href="/">Return to the live station</Link></article></main>;
}
