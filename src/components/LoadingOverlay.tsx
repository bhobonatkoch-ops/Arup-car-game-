export function LoadingOverlay({
  progress,
  label,
  mapName,
}: {
  progress: number;
  label: string;
  mapName: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0d10] p-6">
      <div className="w-full max-w-md space-y-4 text-center">
        <div className="text-xs font-semibold tracking-widest text-amber-400 uppercase">
          Loading Track
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
          {mapName}
        </h2>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-amber-500 transition-all duration-150"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{label}</span>
          <span className="font-mono-num text-amber-400">{Math.round(progress)}%</span>
        </div>
      </div>
    </div>
  );
}
