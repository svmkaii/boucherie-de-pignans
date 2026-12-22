export default function Loading() {
  return (
    <div className="animate-fade-in">
      <div className="mb-5">
        <div className="h-7 w-40 rounded-md skeleton" />
        <div className="h-4 w-32 rounded-md mt-2 skeleton" />
      </div>
      <div className="h-12 rounded-xl mb-5 skeleton" />
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-4 flex items-center gap-3" style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}>
            <div className="w-10 h-10 rounded-xl skeleton" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-1/2 rounded skeleton" />
              <div className="h-3 w-1/3 rounded skeleton" />
            </div>
            <div className="h-4 w-16 rounded skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
}
