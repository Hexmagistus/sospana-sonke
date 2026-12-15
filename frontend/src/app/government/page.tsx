import { redirect } from "next/navigation";

// The Government group page has been removed from the site; send any old links home.
export default function Page() {
  redirect("/");
}
