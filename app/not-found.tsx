import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
      <div className="max-w-md rounded-lg border border-line bg-white p-6">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted">That record or page is not available.</p>
        <Link className="mt-4 inline-flex text-sm font-semibold text-pine underline" href="/dashboard">
          Back to the dashboard
        </Link>
      </div>
    </div>
  );
}
