export default function Loading() {
  return (
    <div className="animate-fade-in">
      <div className="mb-5">
        <div className="h-7 w-32 rounded-md skeleton" />
        <div className="h-4 w-64 rounded-md mt-2 skeleton" />
      </div>
      <div className="rounded-3xl mb-4" style={{ background: "#1C1612", aspectRatio: "1 / 1" }} />
      <div className="h-12 rounded-xl mb-5 skeleton" />
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}>
            <div className="w-12 h-12 rounded-xl skeleton" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-2/3 rounded skeleton" />
              <div className="h-3 w-1/4 rounded skeleton" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
