interface SectionHeadingProps {
  title: string;
  withBrackets?: boolean;
  className?: string;
}

export function SectionHeading({
  title,
  withBrackets = true,
  className = '',
}: SectionHeadingProps) {
  return (
    <div className={`flex justify-center ${className}`.trim()}>
      <div className="relative inline-block px-6 py-2">
        {withBrackets && (
          <>
            <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-xl border-b-2 border-l-2 border-lime-500/80" />
            <span className="absolute right-0 top-0 h-5 w-5 rounded-tr-xl border-r-2 border-t-2 border-lime-500/80" />
          </>
        )}
        <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          {title}
        </h2>
      </div>
    </div>
  );
}