// Text files that esbuild inlines into the bundle.
declare module "*.md" {
  const text: string;
  export default text;
}
