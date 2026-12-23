export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-6 px-4 py-10">
      <p className="text-lg font-semibold text-primary">{process.env.NEXT_PUBLIC_APP_NAME ?? "Gym Manager"}</p>
      {children}
    </main>
  );
}
