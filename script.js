
/* =====================================================
   STUDYGENIE AI - COMPLETE JAVASCRIPT
   CHAT + QUIZ + NOTES + PROGRESS + VOICE
   FULL UPDATED VERSION
===================================================== */

const API_URL = "http://localhost:8080/api";

/* ================= 1. HELPER FUNCTIONS ================= */

const $ = id => document.getElementById(id);

function showElement(element, show) {
    if (element) {
        element.style.display = show ? "" : "none";
    }
}

async function sendAPIRequest(endpoint, data) {
    const response = await fetch(API_URL + endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(data)
    });

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("Server returned an invalid response.");
    }

    if (!response.ok) {
        throw new Error(
            result.error ||
            result.message ||
            "Server error: " + response.status
        );
    }

    return result;
}

/* ================= 2. MARKDOWN FORMATTER ================= */

function escapeHTML(text) {
    return text.replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function formatInlineMarkdown(text) {
    let result = escapeHTML(text);

    // Remove unwanted escaped Markdown symbols
    result = result.replace(/\\([*#_])/g, "$1");

    // Remove unwanted spaces from AI response
    result = result.replace(/&amp;#x20;/gi, " ");

    // Inline code
    result = result.replace(
        /`([^`]+)`/g,
        "<code>$1</code>"
    );

    // Bold
    result = result.replace(
        /\*\*(.*?)\*\*/g,
        "<strong>$1</strong>"
    );

    // Italic
    result = result.replace(
        /\*(.*?)\*/g,
        "<em>$1</em>"
    );

    return result;
}

function formatMarkdown(text) {
    const lines = text.replace(/\r/g, "").split("\n");

    let html = "";
    let paragraph = [];
    let listType = null;

    function closeParagraph() {
        if (paragraph.length > 0) {
            html += "<p>" +
                paragraph.map(formatInlineMarkdown).join("<br>") +
                "</p>";

            paragraph = [];
        }
    }

    function closeList() {
        if (listType) {
            html += listType === "ol" ? "</ol>" : "</ul>";
            listType = null;
        }
    }

    for (const originalLine of lines) {
        const line = originalLine.trim();

        if (!line) {
            closeParagraph();
            closeList();
            continue;
        }

        // Headings
        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);

        if (headingMatch) {
            closeParagraph();
            closeList();

            const level = headingMatch[1].length + 1;

            html += "<h" + level + ">" +
                formatInlineMarkdown(headingMatch[2]) +
                "</h" + level + ">";

            continue;
        }

        // Bullet list
        const bulletMatch = line.match(/^[-*•]\s+(.+)$/);

        if (bulletMatch) {
            closeParagraph();

            if (listType !== "ul") {
                closeList();
                html += "<ul>";
                listType = "ul";
            }

            html += "<li>" +
                formatInlineMarkdown(bulletMatch[1]) +
                "</li>";

            continue;
        }

        // Numbered list
        const numberMatch = line.match(/^\d+[.)]\s+(.+)$/);

        if (numberMatch) {
            closeParagraph();

            if (listType !== "ol") {
                closeList();
                html += "<ol>";
                listType = "ol";
            }

            html += "<li>" +
                formatInlineMarkdown(numberMatch[1]) +
                "</li>";

            continue;
        }

        closeList();
        paragraph.push(line);
    }

    closeParagraph();
    closeList();

    return html;
}

/* ================= 3. NAVIGATION ================= */

const navLinks = document.querySelectorAll(".nav-link");
const views = document.querySelectorAll(".view");

navLinks.forEach(link => {
    link.addEventListener("click", () => {
        const selectedView = link.dataset.view;

        navLinks.forEach(item =>
            item.classList.remove("active")
        );

        link.classList.add("active");

        views.forEach(view =>
            view.classList.remove("active")
        );

        const target = $(selectedView + "-view");

        if (target) {
            target.classList.add("active");
        }

        if (selectedView === "progress") {
            updateProgress();
        }
    });
});

/* ================= 4. AI CHAT ================= */

const chatForm = $("chat-form");
const userInput = $("user-input");
const chatMessages = $("chat-messages");
const chatWelcome = $("chat-welcome");
const sendButton = $("send-button");

function addMessage(message, sender) {
    const messageBox = document.createElement("div");

    messageBox.className =
        sender === "user"
            ? "message user-message"
            : "message assistant-message";

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = sender === "user" ? "E" : "✦";

    const content = document.createElement("div");
    content.className = "message-content";

    const heading = document.createElement("strong");

    heading.textContent =
        sender === "user" ? "You" : "StudyGenie AI";

    const paragraph = document.createElement("div");
    paragraph.className = "message-text";

    if (sender === "user") {
        paragraph.textContent = message;
    } else {
        paragraph.innerHTML = formatMarkdown(message);
    }

    content.appendChild(heading);
    content.appendChild(paragraph);

    if (sender === "assistant") {
        const listenButton = document.createElement("button");

        listenButton.type = "button";
        listenButton.className = "speak-button";
        listenButton.textContent = "🔊 Listen";

        listenButton.addEventListener("click", () => {
            speakResponse(message);
        });

        content.appendChild(listenButton);
    }

    messageBox.appendChild(avatar);
    messageBox.appendChild(content);

    if (chatMessages) {
        chatMessages.appendChild(messageBox);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    return messageBox;
}

function showLoading() {
    const loading = addMessage(
        "StudyGenie is thinking...",
        "assistant"
    );

    loading.classList.add("loading-message");

    return loading;
}

async function sendMessage() {
    if (!userInput || !sendButton) return;

    const question = userInput.value.trim();

    if (!question || sendButton.disabled) return;

    if (chatWelcome) {
        chatWelcome.style.display = "none";
    }

    addMessage(question, "user");

    userInput.value = "";

    const loading = showLoading();

    sendButton.disabled = true;

    try {
        const data = await sendAPIRequest("/chat", {
            message: question,
            subject: "study",
            mode: "academic"
        });

        loading.remove();

        // Accept all supported backend response names
        const answer =
            data.reply ||
            data.response ||
            data.answer;

        if (
            typeof answer !== "string" ||
            !answer.trim()
        ) {
            throw new Error("AI returned an empty answer.");
        }

        addMessage(answer.trim(), "assistant");

    } catch (error) {
        loading.remove();

        addMessage(
            "Unable to get an AI response.\n\n" + error.message,
            "assistant"
        );

        console.error("Chat error:", error);

    } finally {
        sendButton.disabled = false;
        userInput.focus();
    }
}

if (chatForm) {
    chatForm.addEventListener("submit", event => {
        event.preventDefault();
        sendMessage();
    });
}

document.querySelectorAll(".quick-prompt").forEach(button => {
    button.addEventListener("click", () => {
        if (!userInput) return;

        userInput.value = button.dataset.prompt || "";
        sendMessage();
    });
});

/* ================= 5. TEXT TO SPEECH ================= */

function speakResponse(text) {
    if (!("speechSynthesis" in window)) {
        alert("Speech is not supported in this browser.");
        return;
    }

    window.speechSynthesis.cancel();

    const speech = new SpeechSynthesisUtterance(text);

    speech.lang = "en-US";
    speech.rate = 0.9;

    window.speechSynthesis.speak(speech);
}

/* ================= 6. VOICE INPUT ================= */

const micButton = $("mic-button");

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

if (SpeechRecognition && micButton) {
    const recognition = new SpeechRecognition();

    recognition.lang = "en-US";
    recognition.interimResults = false;

    micButton.addEventListener("click", () => {
        try {
            recognition.start();
            micButton.textContent = "🔴";
        } catch (error) {
            console.log("Microphone is already active.");
        }
    });

    recognition.onresult = event => {
        userInput.value =
            event.results[0][0].transcript;

        userInput.focus();
    };

    recognition.onend = () => {
        micButton.textContent = "🎤";
    };

    recognition.onerror = event => {
        micButton.textContent = "🎤";
        console.error("Voice error:", event.error);
    };

} else if (micButton) {
    micButton.addEventListener("click", () => {
        alert("Voice input is not supported in this browser.");
    });
}

/* ================= 7. QUIZ ELEMENTS ================= */

const quizSetup = $("quiz-setup");
const quizArea = $("quiz-area");
const quizResult = $("quiz-result");

const startQuizButton = $("start-quiz");
const nextQuestionButton = $("next-question");
const restartQuizButton = $("restart-quiz");

const questionText = $("question-text");
const optionsContainer = $("options-container");

const questionCount = $("question-count");
const quizScore = $("quiz-score");
const progressFill = $("progress-fill");
const finalScore = $("final-score");

const quizSubject = $("quiz-subject");
const customSubjectWrapper = $("custom-subject-wrapper");
const customSubjectInput = $("quiz-custom-subject");

const quizTopicInput = $("quiz-topic");
const quizCountInput = $("quiz-count");
const reviewContainer = $("quiz-review");

const explanationBox = $("explanation-box");
const explanationText = $("explanation-text");

let currentQuestions = [];
let currentIndex = 0;
let score = 0;
let selectedAnswer = false;
let selectedTopic = "";

const QUIZ_BATCH_SIZE = 10;

/* ================= 8. CUSTOM SUBJECT ================= */

if (quizSubject) {
    quizSubject.addEventListener("change", () => {
        const isOther = quizSubject.value === "Other";

        showElement(customSubjectWrapper, isOther);

        if (isOther && customSubjectInput) {
            customSubjectInput.focus();
        }
    });
}

/* ================= 9. QUIZ API ================= */

async function requestQuizBatch(topic, count) {
    const data = await sendAPIRequest("/quiz", {
        topic: topic,
        count: count,
        difficulty: "medium",
        subject: "academic"
    });

    if (
        !Array.isArray(data.questions) ||
        data.questions.length !== count
    ) {
        throw new Error(
            "AI returned an incorrect number of questions."
        );
    }

    return data.questions;
}

/* ================= 10. START QUIZ ================= */

async function startQuiz() {
    if (!startQuizButton || startQuizButton.disabled) return;

    let subject = quizSubject.value;

    if (subject === "Other") {
        subject = customSubjectInput.value.trim();

        if (!subject) {
            alert("Please enter your subject.");
            customSubjectInput.focus();
            return;
        }
    }

    const requestedCount = Number(quizCountInput.value);

    if (
        !Number.isSafeInteger(requestedCount) ||
        requestedCount < 1
    ) {
        alert("Enter a positive whole number.");
        quizCountInput.focus();
        return;
    }

    const topic = quizTopicInput.value.trim();

    selectedTopic = topic
        ? subject + " - " + topic
        : subject + " - General Quiz";

    currentQuestions = [];
    currentIndex = 0;
    score = 0;
    selectedAnswer = false;

    showElement(quizSetup, false);
    showElement(quizResult, false);
    showElement(quizArea, true);

    questionText.textContent = "Preparing your quiz...";

    optionsContainer.innerHTML = "";

    if (explanationBox) {
        showElement(explanationBox, false);
    }

    startQuizButton.disabled = true;

    try {
        const totalBatches =
            Math.ceil(requestedCount / QUIZ_BATCH_SIZE);

        let remaining = requestedCount;

        for (let batch = 1; batch <= totalBatches; batch++) {
            const batchCount =
                Math.min(QUIZ_BATCH_SIZE, remaining);

            questionText.textContent =
                "Generating quiz... Batch " +
                batch + " of " + totalBatches +
                ". Please wait.";

            const questions = await requestQuizBatch(
                selectedTopic,
                batchCount
            );

            currentQuestions.push(...questions);

            remaining -= batchCount;
        }

        quizScore.textContent = "Score: 0";

        showQuestion();

    } catch (error) {
        questionText.textContent =
            "Unable to generate quiz.";

        optionsContainer.innerHTML = "";

        const errorText = document.createElement("p");
        errorText.textContent = error.message;

        const backButton = document.createElement("button");

        backButton.type = "button";
        backButton.className = "primary-button";
        backButton.textContent = "Back to Quiz Setup";

        backButton.addEventListener("click", () => {
            showElement(quizArea, false);
            showElement(quizSetup, true);
        });

        optionsContainer.appendChild(errorText);
        optionsContainer.appendChild(backButton);

        console.error("Quiz error:", error);

    } finally {
        startQuizButton.disabled = false;
    }
}

if (startQuizButton) {
    startQuizButton.addEventListener("click", startQuiz);
}

/* ================= 11. DISPLAY QUESTION ================= */

function showQuestion() {
    const currentQuestion = currentQuestions[currentIndex];

    if (
        !currentQuestion ||
        !Array.isArray(currentQuestion.options) ||
        currentQuestion.options.length !== 4 ||
        !Number.isInteger(currentQuestion.answer) ||
        currentQuestion.answer < 0 ||
        currentQuestion.answer >= 4
    ) {
        questionText.textContent =
            "Invalid question received from AI.";

        return;
    }

    selectedAnswer = false;

    questionCount.textContent =
        "Question " + (currentIndex + 1) +
        " of " + currentQuestions.length;

    questionText.textContent = currentQuestion.question;

    progressFill.style.width =
        (currentIndex / currentQuestions.length * 100) + "%";

    nextQuestionButton.disabled = true;

    nextQuestionButton.textContent =
        currentIndex === currentQuestions.length - 1
            ? "Finish Quiz"
            : "Next Question →";

    showElement(nextQuestionButton, false);

    if (explanationBox) {
        showElement(explanationBox, false);
    }

    if (explanationText) {
        explanationText.textContent = "";
    }

    optionsContainer.innerHTML = "";

    currentQuestion.options.forEach((option, index) => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "option-button";
        button.textContent = option;

        button.addEventListener("click", () => {
            selectOption(index, button);
        });

        optionsContainer.appendChild(button);
    });
}

/* ================= 12. CHECK ANSWER ================= */

function selectOption(index, selectedButton) {
    if (selectedAnswer) return;

    selectedAnswer = true;

    const currentQuestion = currentQuestions[currentIndex];
    const correctAnswer = currentQuestion.answer;

    currentQuestion.userAnswer = index;
    currentQuestion.isCorrect = index === correctAnswer;

    const allOptions =
        optionsContainer.querySelectorAll(".option-button");

    allOptions.forEach((button, i) => {
        button.disabled = true;

        if (i === correctAnswer) {
            button.classList.add("correct");
        }
    });

    if (index === correctAnswer) {
        score++;
        selectedButton.classList.add("correct");
    } else {
        selectedButton.classList.add("wrong");
    }

    quizScore.textContent = "Score: " + score;

    if (explanationBox && explanationText) {
        explanationText.textContent =
            "Correct answer: " +
            currentQuestion.options[correctAnswer] +
            "\n\nExplanation: " +
            (currentQuestion.explanation ||
                "No explanation available.");

        showElement(explanationBox, true);

    } else {
        console.error("Quiz explanation HTML elements are missing.");
    }

    nextQuestionButton.disabled = false;
    showElement(nextQuestionButton, true);
}

/* ================= 13. NEXT QUESTION ================= */

if (nextQuestionButton) {
    nextQuestionButton.addEventListener("click", () => {
        if (nextQuestionButton.disabled) return;

        if (currentIndex < currentQuestions.length - 1) {
            currentIndex++;
            showQuestion();
        } else {
            finishQuiz();
        }
    });
}

/* ================= 14. FINISH QUIZ ================= */

function finishQuiz() {
    showElement(quizArea, false);
    showElement(quizResult, true);

    const total = currentQuestions.length;

    if (total === 0) return;

    const percentage =
        Math.round((score / total) * 100);

    if (progressFill) {
        progressFill.style.width = "100%";
    }

    finalScore.textContent =
        "You scored " + score +
        " out of " + total +
        " questions (" + percentage + "%).";

    showQuizReview();

    saveQuizResult({
        topic: selectedTopic,
        score: score,
        total: total,
        percentage: percentage,
        date: new Date().toLocaleDateString()
    });
}

/* ================= 15. QUIZ REVIEW ================= */

function showQuizReview() {
    if (!reviewContainer) return;

    reviewContainer.innerHTML = "";

    const heading = document.createElement("h2");
    heading.textContent = "Detailed Quiz Review";

    reviewContainer.appendChild(heading);

    currentQuestions.forEach((question, index) => {
        const card = document.createElement("div");

        card.className = "review-question";

        const title = document.createElement("h3");

        title.textContent =
            "Question " + (index + 1) +
            ": " + question.question;

        const userAnswer = document.createElement("p");

        userAnswer.textContent =
            question.userAnswer === undefined
                ? "Your answer: Not answered"
                : "Your answer: " +
                  question.options[question.userAnswer];

        const correctAnswer = document.createElement("p");

        correctAnswer.textContent =
            "Correct answer: " +
            question.options[question.answer];

        const status = document.createElement("strong");

        status.textContent = question.isCorrect
            ? "Result: Correct ✓"
            : "Result: Wrong ✗";

        status.className =
            question.isCorrect ? "correct" : "wrong";

        const explanation = document.createElement("p");

        explanation.textContent =
            "Explanation: " +
            (question.explanation || "No explanation available.");

        card.appendChild(title);
        card.appendChild(userAnswer);
        card.appendChild(correctAnswer);
        card.appendChild(status);
        card.appendChild(explanation);

        reviewContainer.appendChild(card);
    });
}

/* ================= 16. RESTART QUIZ ================= */

if (restartQuizButton) {
    restartQuizButton.addEventListener("click", () => {
        showElement(quizResult, false);
        showElement(quizSetup, true);
    });
}

/* ================= 17. QUIZ HISTORY ================= */

function getQuizHistory() {
    try {
        return JSON.parse(
            localStorage.getItem("studyGenieHistory")
        ) || [];
    } catch {
        return [];
    }
}

function saveQuizResult(result) {
    const history = getQuizHistory();

    history.push(result);

    try {
        localStorage.setItem(
            "studyGenieHistory",
            JSON.stringify(history)
        );
    } catch (error) {
        console.error("Could not save quiz history:", error);
    }

    updateProgress();
}

/* ================= 18. PROGRESS TRACKER ================= */

function updateProgress() {
    const history = getQuizHistory();

    const totalQuizzes = history.length;

    let bestScore = 0;
    let totalPercentage = 0;

    history.forEach(item => {
        totalPercentage += item.percentage;
        bestScore = Math.max(bestScore, item.percentage);
    });

    const averageScore = totalQuizzes
        ? Math.round(totalPercentage / totalQuizzes)
        : 0;

    if ($("total-quizzes")) {
        $("total-quizzes").textContent = totalQuizzes;
    }

    if ($("best-score")) {
        $("best-score").textContent = bestScore + "%";
    }

    if ($("average-score")) {
        $("average-score").textContent = averageScore + "%";
    }

    const historyContainer = $("quiz-history");

    if (!historyContainer) return;

    historyContainer.innerHTML = "";

    if (totalQuizzes === 0) {
        historyContainer.textContent =
            "No quiz attempts yet. Complete a quiz to see your results.";

        return;
    }

    history.slice().reverse().forEach(item => {
        const historyItem = document.createElement("div");

        historyItem.className = "history-item";

        const description = document.createElement("span");

        description.textContent =
            item.topic + " · " + item.date;

        const result = document.createElement("strong");

        result.textContent =
            item.score + "/" + item.total +
            " (" + item.percentage + "%)";

        historyItem.appendChild(description);
        historyItem.appendChild(result);

        historyContainer.appendChild(historyItem);
    });
}

/* ================= 19. NOTES GENERATOR ================= */

const notesSubject = $("notes-subject");
const notesTopic = $("notes-topic");
const notesDetail = $("notes-detail");

const generateNotesButton = $("generate-notes");
const notesSetup = $("notes-setup");
const notesOutput = $("notes-output");
const notesContent = $("notes-content");

let generatedNotes = "";

async function generateNotes() {
    if (!generateNotesButton || generateNotesButton.disabled) return;

    const subject = notesSubject.value.trim();
    const topic = notesTopic.value.trim();
    const detail = notesDetail.value;

    if (!subject) {
        alert("Please enter your subject.");
        notesSubject.focus();
        return;
    }

    if (!topic) {
        alert("Please enter your topic.");
        notesTopic.focus();
        return;
    }

    generateNotesButton.disabled = true;

    generateNotesButton.textContent =
        "Generating Notes...";

    showElement(notesOutput, true);
    showElement(notesSetup, true);

    notesContent.textContent =
        "StudyGenie is preparing your notes. Please wait...";

    try {
        const data = await sendAPIRequest("/notes", {
            subject: subject,
            topic: topic,
            detail: detail
        });

        if (
            typeof data.notes !== "string" ||
            !data.notes.trim()
        ) {
            throw new Error("AI returned empty notes.");
        }

        generatedNotes = data.notes;

        displayNotes(generatedNotes);

        showElement(notesSetup, false);
        showElement(notesOutput, true);

    } catch (error) {
        notesContent.textContent =
            "Unable to generate notes.\n\n" + error.message;

        showElement(notesSetup, true);
        showElement(notesOutput, true);

        console.error("Notes error:", error);

    } finally {
        generateNotesButton.disabled = false;

        generateNotesButton.textContent =
            "✨ Generate Notes";
    }
}

function displayNotes(text) {
    if (!notesContent) return;

    notesContent.innerHTML = formatMarkdown(text);
}

if (generateNotesButton) {
    generateNotesButton.addEventListener("click", generateNotes);
}

/* ================= 20. COPY NOTES ================= */

const copyNotesButton = $("copy-notes");

if (copyNotesButton) {
    copyNotesButton.addEventListener("click", async () => {
        if (!generatedNotes) return;

        try {
            await navigator.clipboard.writeText(generatedNotes);

            copyNotesButton.textContent = "✓ Copied!";

            setTimeout(() => {
                copyNotesButton.textContent = "📋 Copy";
            }, 1500);

        } catch (error) {
            alert("Could not copy notes. Please select and copy manually.");
        }
    });
}

/* ================= 21. DOWNLOAD NOTES ================= */

const downloadNotesButton = $("download-notes");

if (downloadNotesButton) {
    downloadNotesButton.addEventListener("click", () => {
        if (!generatedNotes) return;

        const blob = new Blob(
            [generatedNotes],
            { type: "text/plain;charset=utf-8" }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = "StudyGenie_Notes.txt";

        document.body.appendChild(link);

        link.click();
        link.remove();

        URL.revokeObjectURL(url);
    });
}

/* ================= 22. NEW NOTES ================= */

const newNotesButton = $("new-notes");

if (newNotesButton) {
    newNotesButton.addEventListener("click", () => {
        generatedNotes = "";

        if (notesContent) {
            notesContent.innerHTML = "";
        }

        showElement(notesOutput, false);
        showElement(notesSetup, true);
    });
}

/* ================= 23. INITIAL SETUP ================= */

updateProgress();

console.log(
    "StudyGenie AI JavaScript loaded successfully."
);
