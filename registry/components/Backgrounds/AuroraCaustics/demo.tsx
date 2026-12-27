import { AuroraCaustics, type AuroraCausticsProps } from './TS-TW/AuroraCaustics';

export default function AuroraCausticsDemo(props: AuroraCausticsProps) {
  return (
    <div className="relative h-[calc(100vh-61px)] min-h-[420px] w-full overflow-hidden bg-[#060913]">
      <AuroraCaustics
        speed={props.speed ?? 1.0}
        intensity={props.intensity ?? 1.2}
        warp={props.warp ?? 1.9}
        primaryColor={props.primaryColor ?? '#3B82F6'}
        secondaryColor={props.secondaryColor ?? '#0D9488'}
        interactive={props.interactive ?? true}
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <div
          className="flex flex-col items-center rounded-[24px] px-8 py-6 backdrop-blur-xl"
          style={{
            background: 'rgba(13, 19, 36, 0.56)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.18)',
          }}
        >
          <h2
            className="text-4xl font-bold tracking-tight text-[#F2F5FA] sm:text-6xl"
            style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
          >
            Aurora Caustics
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#9BA8BF] sm:text-base">
            Domain-warped FBM liquid caustics rendered live on WebGL2 with damped pointer lensing.
          </p>
        </div>
      </div>
    </div>
  );
}
