// RGB in [0,1]. The SVG preview and the exported lookup table share the same transform.
export const grades = [
  {
    id: "amber-film",
    number: "01",
    scene: "A silhouetted figure above the city at sunset",
    focus: "48% center",
    name: "Amber Film",
    detail: "Warm highlights",
    matrix: [
      [1.12, 0.09, -0.05, 0.018],
      [0.02, 1.04, -0.06, -0.012],
      [-0.12, 0.04, 0.86, 0.055],
    ],
  },
  {
    id: "arctic-blue",
    number: "02",
    scene: "Clouds drifting over snow-covered peaks in the Swiss Alps",
    focus: "63% center",
    name: "Arctic Blue",
    detail: "Cool shadows",
    matrix: [
      [0.91, -0.05, -0.06, -0.014],
      [-0.06, 1.08, 0.04, 0.008],
      [-0.05, 0.08, 1.11, 0.055],
    ],
  },
  {
    id: "silver-mono",
    number: "03",
    scene: "People walking past illuminated shops in Tokyo at night",
    focus: "48% center",
    name: "Silver Mono",
    detail: "Black and white",
    matrix: Array.from({ length: 3 }, () => [0.25, 0.79, 0.09, -0.05]),
  },
  {
    id: "rose-dusk",
    number: "04",
    scene: "Waves rolling towards a palm-lined beach at dusk",
    focus: "38% center",
    name: "Rose Dusk",
    detail: "Soft pink highlights",
    matrix: [
      [1.015, 0.06, -0.035, 0.02],
      [0.03, 0.9, 0.015, 0.004],
      [0.09, -0.05, 0.915, 0.046],
    ],
  },
];
export type Grade = (typeof grades)[number];

export const lookAsset = (grade: Grade, extension: "mp4" | "webm" | "jpg" = "jpg") =>
  "/looks/" + grade.id + "." + extension;

export function colorMatrix(grade: Grade) {
  return [...grade.matrix.flatMap(([r, g, b, k]) => [r, g, b, 0, k]), 0, 0, 0, 1, 0].join(" ");
}

export const cubeSize = 33;

// Yield one blue plane at a time so the UI can measure work and paint between slices.
export function* cubePlanes(grade: Grade) {
  const size = cubeSize;
  const lines = [
    'TITLE "RK ' + grade.name + '"',
    "LUT_3D_SIZE " + size,
    "DOMAIN_MIN 0 0 0",
    "DOMAIN_MAX 1 1 1",
  ];
  // .cube files vary red fastest, then green, then blue.
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lines.push(
          grade.matrix
            .map(([red, green, blue, offset]) => {
              const value = (red * r + green * g + blue * b) / (size - 1) + offset;
              return Math.min(1, Math.max(0, value)).toFixed(6);
            })
            .join(" "),
        );
      }
    }
    yield lines.join("\n") + "\n";
    lines.length = 0;
  }
}
