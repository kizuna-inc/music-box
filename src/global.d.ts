// Static asset imports: loaded as raw text at build time so the compiled
// binary embeds them. (The *.html case is typed by bun-types as HTMLBundle;
// the runtime value is a string, so it's cast at the use site.)
declare module '*.css' {
  const content: string
  export default content
}

declare module '*.js' {
  const content: string
  export default content
}
