import * as vscode from 'vscode';
import * as dotenv from "dotenv";
import * as path from "path";


dotenv.config({
  path: path.join(__dirname, "..", ".env")
});

// 에러내용만 복사되도록
const isErrorLog = (text: string) => {
  return (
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

//  watcher에서도 사용
let lastText = "";

const startClipboardWatcher = async () => {
  lastText = await vscode.env.clipboard.readText();
  let isPromptOpen = false;

  setInterval(async () => {
    if (isPromptOpen) return;

    const text = await vscode.env.clipboard.readText();

    if (!text || text === lastText) return;

    lastText = text;

    if (!isErrorLog(text)) return;

    isPromptOpen = true;

    vscode.window
      .showInformationMessage("에러 로그를 검색 하시겠습니까?", "분석", "취소")
      .then((choice) => {
        if (choice === "분석") {
          vscode.commands.executeCommand(
            "ai-error-analyze.autoAnalyze",
            text
          );
        }
        isPromptOpen = false;
      });
  }, 1000);
};

// activate
export async function activate(context: vscode.ExtensionContext) {
  //클립보드 초기화
  await vscode.env.clipboard.writeText("");
  console.log("🚀 익스텐션 활성화됨");
  console.log("API KEY:", process.env.OPENAI_API_KEY);

  const disposable = vscode.commands.registerCommand(
    "ai-error-analyze.autoAnalyze",
    async (text?:string) => {
      // 🔥 전달된 값 우선 사용
    if (!text) {
      text = await vscode.env.clipboard.readText();
    }

    if (!text) {
      vscode.window.showWarningMessage("검색할 에러코드를 드래그하세요!");
      return;
    }

    console.log('⚠️ 에러복사내용 ::::: ', text);

    if (!isErrorLog(text)) {
      vscode.window.showWarningMessage("에러 로그가 아닙니다.");
      return;
    }
      
    vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "AI가 에러 분석 중...",
      },
      async () => {
        const result = await analyzeWithAI(text);
        showResultWebview(result);
      }
    )
    }
  );

  context.subscriptions.push(disposable);
  startClipboardWatcher();
}

export function deactivate() {}


// 🔥 AI 함수 (맨 아래)
const analyzeWithAI = async (errorText: string) => {
  const prompt = `
      다음 에러를 분석해서 아래 형식으로 답변해줘:

      [원인]
      ...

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
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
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

const showResultWebview = (result: string) => {
  const safe = result.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const panel = vscode.window.createWebviewPanel(
    "aiErrorResult",
    "🧠 AI Error Analysis",
    vscode.ViewColumn.Beside,
    { enableScripts: true }
  );

  panel.webview.html = `
    <html>
      <body style="font-family: sans-serif; padding: 20px;">
        <h2>🧠 AI 에러 분석 결과</h2>

        <div style="white-space: pre-wrap; line-height: 1.6;">
          ${safe}
        </div>
      </body>
    </html>
  `;
};