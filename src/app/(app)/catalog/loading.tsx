export default function Loading() {
  return (
    <div className="animate-fade-in">
      <div className="flex items-end justify-between mb-5">
        <div>
          <div className="h-7 w-36 rounded-md skeleton" />
          <div className="h-4 w-44 rounded-md mt-2 skeleton" />
        </div>
        <div className="h-10 w-24 rounded-xl skeleton" />
      </div>
      <div className="h-12 rounded-xl mb-4 skeleton" />
      <div className="flex gap-2 mb-4 overflow-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-9 w-20 rounded-xl skeleton shrink-0" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-4 space-y-3" style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}>
            <div className="w-12 h-12 rounded-xl skeleton" />
            <div className="h-3 w-3/4 rounded skeleton" />
            <div className="h-3 w-1/2 rounded skeleton" />
            <div className="h-4 w-1/3 rounded skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
}
