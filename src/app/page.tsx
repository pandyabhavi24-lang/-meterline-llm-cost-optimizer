import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 flex-col justify-center">
        <Hero />
      </main>
    </div>
  );
}
