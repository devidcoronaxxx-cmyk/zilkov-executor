import { NextResponse, type NextRequest } from 'next/server'

const RELEASE = 'https://github.com/devidcoronaxxx-cmyk/zilkov-executor/releases/download/v8.0.0'

const files: Record<string, string> = {
  installer: `${RELEASE}/Zilkov.Executor.Setup.8.0.0.exe`,
  portable: `${RELEASE}/Zilkov-Executor-8.0.0-portable.exe`,
}

export function GET(
  _request: NextRequest,
  { params }: { params: { file: string } }
) {
  const target = files[params.file]

  if (!target) {
    return new NextResponse('Not found', { status: 404 })
  }

  return NextResponse.redirect(target)
}
