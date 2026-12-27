const STACK_ITEMS = [
  { name: 'WebGL2', role: 'Shader target' },
  { name: 'OGL', role: 'Minimal renderer' },
  { name: 'React 19', role: 'Component runtime' },
  { name: 'TypeScript', role: 'Strict contracts' },
  { name: 'Tailwind v4', role: 'Token styling' },
  { name: 'Motion', role: 'Spring physics' },
];

export function LogoStrip() {
  return (
    <section
      id="specs"
      aria-label="Supported runtime stack"
      className="border-b border-[#f4f2f8]/10 bg-[#0d0a16]/60"
    >
      <div className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8">
        <p className="mb-5 text-xs text-[#9e98ae]">Built directly on open web standards and minimal libraries</p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {STACK_ITEMS.map((item) => (
            <div
              key={item.name}
              className="flex min-w-0 items-center gap-2.5 rounded-md border border-[#f4f2f8]/10 bg-[#060010]/70 px-3.5 py-2.5"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <polygon points="7,1 13,4.5 13,9.5 7,13 1,9.5 1,4.5" stroke="#38f2c8" strokeWidth="1.2" />
              </svg>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-[#f4f2f8]">{item.name}</div>
                <div className="truncate text-xs text-[#8f88a3]">{item.role}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default LogoStrip;
