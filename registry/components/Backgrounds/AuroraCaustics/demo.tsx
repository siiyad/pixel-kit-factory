import { AuroraCaustics, type AuroraCausticsProps } from './TS-TW/AuroraCaustics';

export default function AuroraCausticsDemo(props: AuroraCausticsProps) {
  return (
    <div className="relative h-[calc(100vh-61px)] min-h-[420px] w-full overflow-hidden bg-[#060010]">
      <AuroraCaustics
        speed={props.speed ?? 1.0}
        intensity={props.intensity ?? 1.2}
        warp={props.warp ?? 1.9}
        primaryColor={props.primaryColor ?? '#38f2c8'}
        secondaryColor={props.secondaryColor ?? '#3c8c9e'}
        interactive={props.interactive ?? true}
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <div
          className="flex flex-col items-center rounded-2xl px-8 py-6"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(6, 0, 16, 0.72) 0%, rgba(6, 0, 16, 0.36) 58%, rgba(6, 0, 16, 0) 100%)',
          }}
        >
          <h2
            className="text-4xl font-bold tracking-tight text-[#f4f2f8] sm:text-6xl"
            style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
          >
            Aurora Caustics
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#e6e1f2] sm:text-base">
            Domain-warped FBM liquid caustics rendered live on WebGL2 with damped pointer lensing.
          </p>
        </div>
      </div>
    </div>
  );
}
