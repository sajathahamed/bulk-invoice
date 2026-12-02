export function browserMode(): boolean {
  return process.env.NEXT_PUBLIC_BROWSER_MODE === "1";
}
