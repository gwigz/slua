"use client"

import { useRef, useState } from "react"
import Editor from "@monaco-editor/react"
import { IconSettings } from "@tabler/icons-react"
import { PlaygroundTabs } from "~/components/playground-tabs"
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover"
import { Toggle } from "~/components/ui/toggle"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "~/components/ui/tooltip"
import { beforeMount as monacoBeforeMount } from "~/playground/monaco-setup"
import { EDITOR_OPTIONS, useDesktop, useMonacoTheme } from "~/playground/shared"
import { jsonToSlencode } from "~/playground/json-encode"
import { cn } from "~/lib/cn"

const OPTION_KEYS = {
  prettyPrint: "slua.json-playground-pretty",
  tight: "slua.json-playground-tight",
  detectVectors: "slua.json-playground-detect-vectors",
  detectQuaternions: "slua.json-playground-detect-quats",
  detectUuids: "slua.json-playground-detect-uuids",
}

const DEFAULT_JSON = `{
  "name": "My Object",
  "position": { "x": 128.5, "y": 0, "z": 25.3 },
  "rotation": { "x": 0, "y": 0, "z": 0, "w": 1 },
  "owner": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "velocity": "<0, 0, -9.8>",
  "data": [1, 2, 3],
  "active": true
}`

export function JsonPlayground() {
  const monacoTheme = useMonacoTheme()

  const [initialState] = useState(() => {
    const input = localStorage.getItem("slua.json-playground-input") ?? DEFAULT_JSON
    const prettyPrint = localStorage.getItem(OPTION_KEYS.prettyPrint) !== "false"
    const tight = localStorage.getItem(OPTION_KEYS.tight) === "true"
    const detectVectors = localStorage.getItem(OPTION_KEYS.detectVectors) !== "false"
    const detectQuaternions = localStorage.getItem(OPTION_KEYS.detectQuaternions) !== "false"
    const detectUuids = localStorage.getItem(OPTION_KEYS.detectUuids) !== "false"
    const result = jsonToSlencode(
      input,
      { detectVectors, detectQuaternions, detectUuids },
      { prettyPrint, tight },
    )

    return {
      input,
      options: { prettyPrint, tight, detectVectors, detectQuaternions, detectUuids },
      ...result,
    }
  })

  const [input, setInput] = useState(initialState.input)
  const [options, setOptions] = useState(initialState.options)
  const [output, setOutput] = useState(initialState.output)
  const [error, setError] = useState<string | null>(initialState.error)
  const [activeTab, setActiveTab] = useState<"input" | "output">("input")
  const isDesktop = useDesktop()

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function encodeNow(currentInput: string, settings: typeof options) {
    const { prettyPrint, tight, ...detection } = settings
    const result = jsonToSlencode(currentInput, detection, { prettyPrint, tight })

    setOutput(result.output)
    setError(result.error)
  }

  function handleInputChange(value: string | undefined) {
    const text = value ?? ""

    setInput(text)
    localStorage.setItem("slua.json-playground-input", text)

    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
    }

    debounceRef.current = setTimeout(() => {
      encodeNow(text, options)
    }, 300)
  }

  function updateOption(key: keyof typeof options, pressed: boolean) {
    const next = { ...options, [key]: pressed }

    setOptions(next)
    localStorage.setItem(OPTION_KEYS[key], String(pressed))

    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
    }

    encodeNow(input, next)
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-fd-background text-fd-foreground">
      <header className="flex items-center justify-between px-4 py-2 border-b border-fd-border shrink-0">
        <PlaygroundTabs activeTab="json" />
        <TooltipProvider>
          <Popover>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger className="text-fd-muted-foreground hover:text-fd-foreground transition-colors">
                    <IconSettings size={18} />
                  </PopoverTrigger>
                }
              />
              <TooltipContent>Settings</TooltipContent>
            </Tooltip>
            <PopoverContent className="w-auto p-3" side="bottom" align="end">
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-fd-muted-foreground mb-1">Output</p>
                <div className="flex flex-wrap gap-1.5">
                  <Toggle
                    pressed={options.prettyPrint}
                    onPressedChange={(pressed) => updateOption("prettyPrint", pressed)}
                  >
                    Pretty
                  </Toggle>
                  <Toggle
                    pressed={options.tight}
                    onPressedChange={(pressed) => updateOption("tight", pressed)}
                  >
                    Tight
                  </Toggle>
                </div>
                <p className="text-xs font-medium text-fd-muted-foreground mt-1 mb-1">Detection</p>
                <div className="flex flex-wrap gap-1.5">
                  <Toggle
                    pressed={options.detectVectors}
                    onPressedChange={(pressed) => updateOption("detectVectors", pressed)}
                  >
                    Vectors
                  </Toggle>
                  <Toggle
                    pressed={options.detectQuaternions}
                    onPressedChange={(pressed) => updateOption("detectQuaternions", pressed)}
                  >
                    Quats
                  </Toggle>
                  <Toggle
                    pressed={options.detectUuids}
                    onPressedChange={(pressed) => updateOption("detectUuids", pressed)}
                  >
                    UUIDs
                  </Toggle>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </TooltipProvider>
      </header>

      {isDesktop ? (
        <div className="flex flex-1 min-h-0">
          {/* JSON input */}
          <div className="flex flex-col flex-1 min-w-0 border-r border-fd-border">
            <div className="px-3 py-1 text-xs text-fd-muted-foreground border-b border-fd-border">
              JSON
            </div>
            <div className="flex-1 min-h-0">
              <Editor
                defaultLanguage="json"
                defaultValue={input}
                theme={monacoTheme}
                beforeMount={monacoBeforeMount}
                onChange={handleInputChange}
                options={EDITOR_OPTIONS}
              />
            </div>
          </div>

          {/* slencode output */}
          <div className="flex flex-col flex-1 min-w-0">
            <div className="px-3 py-1 text-xs text-fd-muted-foreground border-b border-fd-border">
              slencode
            </div>
            <div className="flex-1 min-h-0">
              <Editor
                language="json"
                value={output}
                theme={monacoTheme}
                beforeMount={monacoBeforeMount}
                options={{ ...EDITOR_OPTIONS, readOnly: true }}
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Mobile tab bar */}
          <div className="flex shrink-0 border-b border-fd-border">
            <button
              className={cn(
                "flex-1 px-3 py-1.5 text-xs transition-colors",
                activeTab === "input"
                  ? "text-fd-foreground border-b-2 border-fd-foreground -mb-px"
                  : "text-fd-muted-foreground",
              )}
              onClick={() => setActiveTab("input")}
            >
              JSON
            </button>
            <button
              className={cn(
                "flex-1 px-3 py-1.5 text-xs transition-colors",
                activeTab === "output"
                  ? "text-fd-foreground border-b-2 border-fd-foreground -mb-px"
                  : "text-fd-muted-foreground",
              )}
              onClick={() => setActiveTab("output")}
            >
              slencode
            </button>
          </div>

          {/* Mobile: both editors always mounted, visibility-toggled to avoid Monaco remount issues */}
          <div className="flex-1 min-h-0 relative">
            <div
              className={cn(
                "absolute inset-0",
                activeTab !== "input" && "invisible pointer-events-none",
              )}
            >
              <Editor
                defaultLanguage="json"
                defaultValue={input}
                theme={monacoTheme}
                beforeMount={monacoBeforeMount}
                onChange={handleInputChange}
                options={EDITOR_OPTIONS}
              />
            </div>
            <div
              className={cn(
                "absolute inset-0",
                activeTab !== "output" && "invisible pointer-events-none",
              )}
            >
              <Editor
                language="json"
                value={output}
                theme={monacoTheme}
                beforeMount={monacoBeforeMount}
                options={{ ...EDITOR_OPTIONS, readOnly: true }}
              />
            </div>
          </div>
        </>
      )}

      {/* Error display */}
      {error && (
        <div className="shrink-0 max-h-36 overflow-y-auto border-t border-fd-border bg-fd-muted/40">
          <div className="flex items-start gap-2 px-4 py-1.5 text-xs font-mono text-red-400">
            <span>{error}</span>
          </div>
        </div>
      )}
    </div>
  )
}
