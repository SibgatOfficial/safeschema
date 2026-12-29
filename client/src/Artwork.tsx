export function Brand() {
  return (
    <div className="brand">
      <svg
        width="31"
        height="34"
        viewBox="0 0 34 36"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="shield" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#12bcd4" />
            <stop offset=".5" stopColor="#415ee7" />
            <stop offset="1" stopColor="#4a3ecb" />
          </linearGradient>
        </defs>
        <path d="m17 1 15 6v10q0 11-15 18Q2 28 2 17V7Z" fill="url(#shield)" />
        <path d="m8 13 9-4 9 4-9 4z" fill="#fff" />
        <path
          d="m8 18 9 4 9-4m-18 5 9 4 9-4"
          stroke="#eeeaff"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
      </svg>
      SafeSchema
    </div>
  );
}

export function Landscape() {
  return (
    <svg
      className="landscape"
      aria-hidden="true"
      viewBox="376 0 424 240"
      fill="none"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2=".25">
          <stop stopColor="#f1efff" />
          <stop offset=".56" stopColor="#e0daff" />
          <stop offset="1" stopColor="#c4bbff" />
        </linearGradient>
        <linearGradient id="face">
          <stop stopColor="#7e66fa" />
          <stop offset="1" stopColor="#4730ba" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="#f1efff" />
          <stop offset=".58" stopColor="#f1efff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#fff8d5" />
          <stop offset="1" stopColor="#ffb780" />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0h800v240H0z" />
      <circle cx="665" cy="95" r="58" fill="url(#sun)" />
      <path
        fill="#b1a4f6"
        d="M0 201Q200 137 350 171T540 129L586 100 638 138 694 112 736 123 800 74V240H0"
      />
      <path fill="#9483e9" d="M237 240Q320 166 466 172T688 156L800 103V240Z" />
      <path
        fill="#7564d7"
        d="M800 144q-71-8-143 25T492 181Q383 149 288 224L229 240H800Z"
      />
      <g stroke="#fff" strokeWidth="1.2" opacity=".58">
        <path
          d="M408 172q96-71 199-50t193 12M444 151q46-122 219-51t137 9"
          strokeDasharray="4 5"
        />
        <circle cx="469" cy="139" r="4" fill="#fff" />
        <circle cx="741" cy="134" r="4" fill="#fff" />
      </g>
      <path d="M800 175q-114 75-241 31t-224 32h465" fill="#4f41b8" />
      <g className="float">
        {[122, 93, 64].map((y, i) => (
          <g key={y} transform={`translate(566 ${y})`}>
            <path d="M-63 0v25c0 30 126 30 126 0V0" fill="url(#face)" />
            <ellipse rx="63" ry="22" fill={i === 2 ? "#fcfbff" : "#cec6ff"} />
            <ellipse rx="49" ry="15" fill={i === 2 ? "#e4dfff" : "#b5a5fb"} />
            <circle cx="-44" cy="26" r="3" fill="#85ffe1" />
            <path
              d="M-35 29l15 3"
              stroke="#e6e2ff"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        ))}
        <path
          d="m638 103 36 14v23q0 29-36 46-36-17-36-46v-23Z"
          fill="#28206d"
          stroke="#f3f2ff"
          strokeWidth="4"
        />
        <path
          d="m623 141 10 10 19-22"
          stroke="#a4f5dc"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M455 63q12 0 12-14 0 14 12 14-12 0-12 14 0-14-12-14M733 52q9 0 9-12 0 12 9 12-9 0-9 12 0-12-9-12"
        fill="#fff"
      />
      <path fill="url(#mist)" d="M0 0h800v240H0z" />
    </svg>
  );
}
