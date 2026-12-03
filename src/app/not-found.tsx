import Link from "next/link";

export default function NotFound() {
  return (
    <main className="space-y-3">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link href="/" className="text-sm underline underline-offset-2">
        Check a domain
      </Link>
    </main>
  );
}
