'use client';

import { useState } from 'react';

export default function WidthDemo() {
  const [width, setWidth] = useState(100);
  return (
    <div>
      <p className="heading overflow-hidden whitespace-nowrap text-step-3" style={{ fontStretch: `${width}%` }}>
        FatalChase
      </p>
      <label className="mt-6 block max-w-md">
        Heading width: {width}%
        <input
          type="range"
          min={50}
          max={150}
          value={width}
          onChange={(e) => setWidth(Number(e.target.value))}
          className="mt-2 block h-6 w-full accent-cobalt"
        />
      </label>
    </div>
  );
}
