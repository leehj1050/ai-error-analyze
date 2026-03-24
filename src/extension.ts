import * as vscode from 'vscode';
import * as dotenv from "dotenv";
import * as path from "path";


dotenv.config({
  path: path.join(__dirname, "..", ".env")
});

// 에러내용만 복사되도록
const isErrorLog = (text: string) => {
  return (
    text.includes("ERROR") ||
    text.includes("Error") ||
    text.includes("error") ||
    text.includes("ERR_") ||
    text.includes("Exception") ||
    text.includes("Failed") ||
    text.includes("at ") ||         // stack trace
    text.includes("npm ERR!") ||
    text.includes("npm error") ||
    text.includes("SyntaxError") ||
    text.includes("TypeError") ||
    text.includes("not found")
  );
};

// activate
let globalContext: vscode.ExtensionContext;

export async function activate(context: vscode.ExtensionContext) {
  globalContext = context;

  console.log("🚀 익스텐션 활성화됨");

  // api key 입력받는 곳
  const setApiKey = vscode.commands.registerCommand(
    "ai-error-analyze.setApiKey",
    async () => {
      const apiKey = await vscode.window.showInputBox({
        prompt: "OpenAI API Key를 입력하세요",
        placeHolder: "sk-...",
        password: true, // 입력값 숨김
        ignoreFocusOut: true
      });

      if (!apiKey) return;

      await context.secrets.store("OPENAI_API_KEY", apiKey);

      vscode.window.showInformationMessage("✅ API Key 저장 완료!");
    }
  );

  context.subscriptions.push(setApiKey)


  const disposable = vscode.commands.registerCommand(
    "ai-error-analyze.autoAnalyze",
    async (text?: string) => {

      // 선택된 텍스트 우선
      const editor = vscode.window.activeTextEditor;
      if (!text && editor && !editor.selection.isEmpty) {
        text = editor.document.getText(editor.selection);
      }

      // fallback
      if (!text) {
        text = await vscode.env.clipboard.readText();
      }

      if (!text) {
        vscode.window.showWarningMessage("에러를 선택하거나 복사해주세요!");
        return;
      }

      if (!isErrorLog(text)) {
        vscode.window.showWarningMessage("에러 로그가 아닙니다.");
        return;
      }

      console.log("🚀🚀 클립보드 내용 :::::: ", text)

      vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "AI가 에러 분석 중...",
        },
        async () => {
          const result = await analyzeWithAI(text!);
          showResultWebview(result);
        }
      );
    }
  );

  context.subscriptions.push(disposable);
}

export function deactivate() {}


// 🔥 AI 함수 (맨 아래)
const analyzeWithAI = async (errorText: string) => {
  const apiKey = await globalContext.secrets.get("OPENAI_API_KEY");

  if (!apiKey) {
    const choice = await vscode.window.showErrorMessage(
      "API Key가 없습니다. 설정하시겠습니까?",
      "설정하기"
    );

    if (choice === "설정하기") {
      vscode.commands.executeCommand("ai-error-analyze.setApiKey");
    }

    return "API Key 없음";
  }

  const prompt = `
      다음 에러를 분석해서 아래 형식으로 답변해줘:

      [원인]
      1. ...
      2. ...

      [해결 방법]
      1. ...
      2. ...

      [실행 명령어]
      \`\`\`bash
      ...
      \`\`\`

      에러:
      ${errorText}
  `;  
  
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      input: prompt
    })
  });

  const data = await res.json() as any;
  console.log("⭐️ GPT 응답 데이터 :::: " , data)
  return data.output?.[0]?.content?.find((c:any) => c.type === "output_text")?.text || "⚠️ 응답 실패 , 다시 시도해주세요!";
};

// 분석결과 단
const parseResult = (text: string) => {
  const cause = text.split("[원인]")[1]?.split("[해결 방법]")[0]?.trim() || "";
  const solution = text.split("[해결 방법]")[1]?.split("[실행 명령어]")[0]?.trim() || "";
  const command = text.split("[실행 명령어]")[1]?.trim() || "";

  return { cause, solution, command };
};

const showResultWebview = (result: string) => {
  const { cause, solution, command } = parseResult(result);

  const panel = vscode.window.createWebviewPanel(
    "aiErrorResult",
    "🧠 AI Error Analysis",
    vscode.ViewColumn.Beside,
    { enableScripts: true }
  );

 panel.webview.html = `
    <html>
      <head>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, sans-serif;
            padding: 20px;
            background: #1e1e1e;
            color: #eaeaea;
          }

          h2 {
            margin-bottom: 20px;
          }

          .card {
            background: #2d2d2d;
            border-radius: 10px;
            padding: 16px;
            margin-bottom: 16px;
            box-shadow: 0 4px 10px rgba(0,0,0,0.3);
          }

          .title {
            font-weight: bold;
            margin-bottom: 10px;
          }

          .cause { color: #ff6b6b; }        /* 빨강 */
          .solution { color: #4dabf7; }     /* 파랑 */
          .command { color: #51cf66; }      /* 초록 */

          pre {
            background: #111;
            padding: 12px;
            border-radius: 6px;
            overflow-x: auto;
          }

          code {
            color: #f8f8f2;
          }
        </style>
      </head>

      <body>
        <h2>🧠 AI 에러 분석 결과</h2>

        <div class="card">
          <div class="title cause">📌 원인</div>
          <div>${cause.replace(/\n/g, "<br/>")}</div>
        </div>

        <div class="card">
          <div class="title solution">🛠 해결 방법</div>
          <div>${solution.replace(/\n/g, "<br/>")}</div>
        </div>

        <div class="card">
          <div class="title command">💻 실행 명령어</div>
          <pre><code>${command}</code></pre>
        </div>

      </body>
    </html>
  `;
};