export function StoreSkeleton() {
  return (
    <div role="status" aria-busy="true" className="store-home store-skeleton">
      <span className="sr-only">Loading PreStore…</span>
      <div className="skeleton-header" aria-hidden="true">
        <i />
        <span>
          <i />
          <i />
        </span>
        <i />
        <i />
        <i />
      </div>
      <i className="skeleton-banner" aria-hidden="true" />
      <div className="skeleton-icons" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((key) => (
          <span key={key}>
            <i />
            <i />
          </span>
        ))}
      </div>
      {[1, 2].map((key) => (
        <div className="skeleton-shelf" aria-hidden="true" key={key}>
          <i />
          <i />
          <div>
            {[1, 2].map((key) => (
              <span key={key}>
                <i />
                <i />
                <i />
                <i />
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
