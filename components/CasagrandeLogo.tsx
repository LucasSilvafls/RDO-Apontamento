import Image from 'next/image';

interface CasagrandeLogoProps {
  variant?: 'sidebar-plate' | 'sidebar-header' | 'login' | 'compact';
  subtitle?: string;
}

export function CasagrandeLogo({
  variant = 'login',
  subtitle = 'AMBIENTE DE RDO',
}: CasagrandeLogoProps) {
  if (variant === 'sidebar-header') {
    return (
      <div className="min-w-0 flex-1 flex items-center pl-0.5">
        <Image
          src="/assets/casagrande-logo-dark.png"
          alt="Casagrande Transportes e Locações"
          width={275}
          height={66}
          priority
          referrerPolicy="no-referrer"
          className="h-[34px] w-auto max-w-[176px] object-contain object-left"
        />
      </div>
    );
  }

  if (variant === 'sidebar-plate') {
    return (
      <div className="px-2 py-1.5">
        <Image
          src="/assets/casagrande-logo-dark.png"
          alt="Casagrande Transportes e Locações"
          width={275}
          height={66}
          priority
          referrerPolicy="no-referrer"
          className="w-full h-auto object-contain"
        />
        <p className="mt-2 pt-2 border-t border-white/15 text-center font-display text-[10px] font-bold tracking-[0.16em] text-white">
          {subtitle}
        </p>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="inline-flex items-center rounded-lg bg-white px-2.5 py-1.5 shadow-xs shrink-0">
        <Image
          src="/assets/casagrande-logo.png"
          alt="Casagrande Transportes e Locações"
          width={275}
          height={66}
          priority
          referrerPolicy="no-referrer"
          className="h-5 w-auto object-contain"
        />
      </div>
    );
  }

  return (
    <div className="inline-block">
      <Image
        src="/assets/casagrande-logo.png"
        alt="Casagrande Transportes e Locações"
        width={275}
        height={66}
        priority
        referrerPolicy="no-referrer"
        className="h-11 w-auto object-contain"
      />
    </div>
  );
}
