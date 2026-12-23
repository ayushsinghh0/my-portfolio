import { usePathname } from "next/navigation";

/** The page's address. Home is made again on the server whenever the GitHub numbers are fetched anew, and the server
 *  then calls it "/index": taken as it is, Home went out with another page's scenery and no mark on its own button,
 *  and every browser that opened it had to throw that away and draw the whole page again. */
export function usePath() {
  const path = usePathname();
  return path === "/index" ? "/" : path;
}
