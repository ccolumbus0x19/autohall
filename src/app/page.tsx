import { redirect } from "next/navigation";
import { getOptionalUserContext } from "@/lib/auth/context";

export default async function HomePage() {
  const auth = await getOptionalUserContext();
  if (!auth.configured || auth.authenticated) {
    redirect("/dashboard");
  }
  redirect("/login");
}
