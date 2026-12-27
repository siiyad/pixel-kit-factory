export function Footer() {
  return (
    <footer className="bg-[#060010] text-[#a7a2b5]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <div className="flex items-center gap-2.5 text-[#f4f2f8]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="20" height="20" rx="5" stroke="#38f2c8" strokeWidth="1.6" />
              <path d="M7 15.5L11.2 8.5L14 13L17 9" stroke="#f4f2f8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-base font-bold" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Kestrel
            </span>
          </div>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#9e98ae]">
            Modular React 19 and WebGL2 template architecture generated and verified with Pixel-Kit Factory.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-8 md:col-span-7 md:justify-items-end">
          <div>
            <h3 className="text-sm font-semibold text-[#f4f2f8]">Platform</h3>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              <li><a href="#architecture" className="hover:text-[#f4f2f8]">Architecture</a></li>
              <li><a href="#workbench" className="hover:text-[#f4f2f8]">Workbench</a></li>
              <li><a href="#pricing" className="hover:text-[#f4f2f8]">Pricing</a></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#f4f2f8]">License</h3>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              <li>MIT Open Source</li>
              <li>React 19 + Vite</li>
              <li>Tailwind CSS v4</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-[#f4f2f8]/10">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-2 px-5 py-6 text-xs text-[#7d7690] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>Kestrel Telemetry Template</span>
          <span>Released under the MIT License</span>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
