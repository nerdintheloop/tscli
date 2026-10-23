export type FileSystemFunctionArguments = {
  paths?: string[]
}

export const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await Bun.file(path).stat()).isDirectory()
  } catch {
    return false
  }
}
