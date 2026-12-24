"use client";
import { useEffect, useContext } from "react";
import { useRouter } from "next/navigation";
import { auth } from "../providers";
import { demo } from "../api";
import { Header } from "../components/header";
export default function Layout({ children }: { children: React.ReactNode }) {
  const token = useContext(auth),
    router = useRouter();
  useEffect(() => {
    if (!demo && !token) router.replace("/");
  }, [router, token]);
  if (!demo && !token) return null;
  return (
    <>
      <Header />
      <main className="wrap">{children}</main>
    </>
  );
}
