import { redirect } from "next/navigation";

// The Application Launchpad has been retired to keep the platform focused on
// core content. Any existing links to /launchpad now land on the homepage.
export default function LaunchpadPage() {
  redirect("/");
}
