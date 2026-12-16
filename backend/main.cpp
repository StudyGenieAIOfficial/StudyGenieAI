
#include <iostream>
#include <string>
#include <stdexcept>
#include <cctype>
#include <algorithm>
#include <unordered_set>
#include <vector>
#include <cstdlib>

#include <httplib.h>
#include <nlohmann/json.hpp>

using namespace std;
using json = nlohmann::json;

// ==========================================
// STUDYGENIE AI - OLLAMA C++ BACKEND
// ==========================================

class AIService {
protected:
    string model = "qwen3:1.7b";
    string ollamaURL = "http://127.0.0.1:11434";

    string cleanJSON(const string& response) {
        size_t start = response.find('{');
        size_t end = response.rfind('}');

        if (start == string::npos ||
            end == string::npos ||
            end < start) {
            return "";
        }

        return response.substr(start, end - start + 1);
    }

    // --------------------------------------
    // IMPROVED OLLAMA REQUEST
    // --------------------------------------

    string askOllama(const string& prompt) {
        httplib::Client client(ollamaURL);

        client.set_connection_timeout(30, 0);
        client.set_read_timeout(180, 0);
        client.set_write_timeout(30, 0);

        // Send request to Ollama
        auto sendRequest = [&](bool includeThink) {
            json request = {
                {"model", model},
                {"prompt", prompt},
                {"stream", false},
                {"options", {
                    {"temperature", 0.3}
                }}
            };

            if (includeThink) {
                request["think"] = false;
            }

            return client.Post(
                "/api/generate",
                request.dump(),
                "application/json"
            );
        };

        // First request
        cout << "Sending request to Ollama..." << endl;

        auto response = sendRequest(true);

        if (!response) {
            throw runtime_error(
                "Could not connect to Ollama. "
                "Make sure Ollama is running."
            );
        }

        if (response->status != 200) {
            throw runtime_error(
                "Ollama HTTP error: " +
                to_string(response->status) +
                " - " + response->body
            );
        }

        json result;

        try {
            result = json::parse(response->body);
        }
        catch (...) {
            throw runtime_error(
                "Ollama returned invalid JSON: " +
                response->body
            );
        }

        string answer = "";

        if (result.contains("response") &&
            result["response"].is_string()) {
            answer = result["response"].get<string>();
        }

        // Retry without think parameter if empty
        if (answer.empty()) {
            cerr << "Empty AI response. Retrying without "
                 << "think parameter..." << endl;

            response = sendRequest(false);

            if (!response) {
                throw runtime_error(
                    "Ollama connection failed during retry."
                );
            }

            if (response->status != 200) {
                throw runtime_error(
                    "Ollama retry HTTP error: " +
                    to_string(response->status) +
                    " - " + response->body
                );
            }

            try {
                result = json::parse(response->body);
            }
            catch (...) {
                throw runtime_error(
                    "Ollama returned invalid JSON during retry."
                );
            }

            if (result.contains("response") &&
                result["response"].is_string()) {
                answer = result["response"].get<string>();
            }
        }

        // Remove whitespace from beginning and end
        size_t first = answer.find_first_not_of(" \n\r\t");

        if (first == string::npos) {
            cerr << "Ollama returned an empty answer." << endl;
            cerr << "Ollama response details: "
                 << result.dump(2) << endl;

            throw runtime_error(
                "Ollama returned an empty answer after retry."
            );
        }

        size_t last = answer.find_last_not_of(" \n\r\t");

        answer = answer.substr(
            first,
            last - first + 1
        );

        cout << "AI response received successfully." << endl;

        return answer;
    }

    // --------------------------------------
    // JSON RESPONSE
    // --------------------------------------

    json askOllamaJSON(const string& prompt) {
        string response = askOllama(prompt);

        string extracted = cleanJSON(response);

        if (extracted.empty()) {
            throw runtime_error(
                "AI did not return valid JSON."
            );
        }

        try {
            return json::parse(extracted);
        }
        catch (...) {
            throw runtime_error(
                "Could not parse AI JSON response."
            );
        }
    }

public:
    virtual ~AIService() = default;
};

// ==========================================
// 1. CHAT ASSISTANT
// ==========================================

class ChatAssistant : public AIService {
public:

    string chat(const string& message) {

        string prompt =
            "You are StudyGenie AI, a helpful educational assistant.\n"
            "Explain concepts in simple and clear language.\n"
            "Use examples when useful.\n"
            "Do not invent facts.\n"
            "Answer the student's question directly.\n"
            "Always provide a useful text answer.\n\n"
            "Student question:\n" + message;

        string reply = askOllama(prompt);

        if (reply.empty()) {
            throw runtime_error(
                "AI could not generate a chat response."
            );
        }

        return reply;
    }
};

// ==========================================
// 2. QUIZ GENERATOR
// ==========================================

class QuizGenerator : public AIService {
private:

    // --------------------------------------
    // VALIDATE QUESTION STRUCTURE
    // --------------------------------------

    bool validateQuestion(const json& question) {
        try {
            if (!question.is_object()) return false;

            if (!question.contains("question") ||
                !question["question"].is_string()) {
                return false;
            }

            if (!question.contains("options") ||
                !question["options"].is_array()) {
                return false;
            }

            if (!question.contains("answer") ||
                !question["answer"].is_number_integer()) {
                return false;
            }

            if (!question.contains("explanation") ||
                !question["explanation"].is_string()) {
                return false;
            }

            if (question["question"].get<string>().empty()) {
                return false;
            }

            if (question["options"].size() != 4) {
                return false;
            }

            int answer = question["answer"].get<int>();

            if (answer < 0 || answer > 3) {
                return false;
            }

            unordered_set<string> uniqueOptions;

            for (const auto& option : question["options"]) {
                if (!option.is_string()) return false;

                string value = option.get<string>();

                if (value.empty()) return false;

                transform(
                    value.begin(),
                    value.end(),
                    value.begin(),
                    [](unsigned char c) {
                        return static_cast<char>(tolower(c));
                    }
                );

                if (!uniqueOptions.insert(value).second) {
                    return false;
                }
            }

            if (question["explanation"].get<string>().empty()) {
                return false;
            }

            return true;
        }
        catch (...) {
            return false;
        }
    }

    // --------------------------------------
    // VERIFY ANSWER AND EXPLANATION
    // --------------------------------------

    bool verifyQuestion(
        json& question,
        const string& topic
    ) {
        try {
            string prompt =
                "You are a strict C++ and academic MCQ examiner.\n"
                "Verify the following multiple-choice question.\n\n"

                "TOPIC:\n" + topic + "\n\n"

                "QUESTION:\n" +
                question["question"].get<string>() + "\n\n"

                "OPTIONS:\n" +
                question["options"].dump(2) + "\n\n"

                "PROPOSED ANSWER INDEX:\n" +
                to_string(question["answer"].get<int>()) + "\n\n"

                "PROPOSED EXPLANATION:\n" +
                question["explanation"].get<string>() + "\n\n"

                "IMPORTANT RULES:\n"
                "1. Evaluate every option separately.\n"
                "2. There must be exactly ONE correct option.\n"
                "3. Reject questions with multiple correct answers.\n"
                "4. Reject questions with no correct answer.\n"
                "5. Do not accept the proposed answer blindly.\n"
                "6. Check the explanation for factual accuracy.\n"
                "7. The explanation must support the correct option.\n"
                "8. Reject contradictory or misleading explanations.\n"
                "9. Reject ambiguous questions.\n"
                "10. Follow standard C++ language rules.\n"
                "11. Class members are private by default.\n"
                "12. A derived class can have public, protected, "
                "or private members.\n"
                "13. Virtual inheritance prevents duplicate "
                "base-class subobjects in diamond inheritance.\n"
                "14. Virtual functions and virtual destructors "
                "are separate uses of the virtual keyword.\n\n"

                "Return ONLY valid JSON:\n"
                "{\n"
                "  \"valid\": true,\n"
                "  \"correct_index\": 0,\n"
                "  \"explanation_valid\": true,\n"
                "  \"corrected_explanation\": \"Accurate explanation\",\n"
                "  \"reason\": \"Verification reason\"\n"
                "}\n\n"

                "If the question is ambiguous or has multiple "
                "correct answers, return valid=false.\n"
                "Do not include markdown or text outside JSON.";

            json result = askOllamaJSON(prompt);

            if (!result.contains("valid") ||
                !result["valid"].is_boolean()) {
                return false;
            }

            if (!result.contains("explanation_valid") ||
                !result["explanation_valid"].is_boolean()) {
                return false;
            }

            if (!result["valid"].get<bool>() ||
                !result["explanation_valid"].get<bool>()) {
                return false;
            }

            if (!result.contains("correct_index") ||
                !result["correct_index"].is_number_integer()) {
                return false;
            }

            if (!result.contains("corrected_explanation") ||
                !result["corrected_explanation"].is_string()) {
                return false;
            }

            int verifiedAnswer =
                result["correct_index"].get<int>();

            if (verifiedAnswer < 0 || verifiedAnswer > 3) {
                return false;
            }

            string correctedExplanation =
                result["corrected_explanation"].get<string>();

            if (correctedExplanation.empty()) {
                return false;
            }

            question["answer"] = verifiedAnswer;
            question["explanation"] = correctedExplanation;

            return true;
        }
        catch (const exception& e) {
            cerr << "Question verification error: "
                 << e.what() << endl;

            return false;
        }
    }

    // --------------------------------------
    // GENERATE QUESTION BATCH
    // --------------------------------------

    json generateBatch(
        const string& topic,
        int count
    ) {
        string prompt =
            "Create exactly " + to_string(count) +
            " multiple-choice questions about: " + topic + ".\n\n"

            "Rules:\n"
            "1. Questions must be academically accurate.\n"
            "2. Each question must have exactly four options.\n"
            "3. There must be exactly ONE correct option.\n"
            "4. All other options must be clearly incorrect.\n"
            "5. Avoid ambiguous wording.\n"
            "6. Avoid multiple correct answers.\n"
            "7. Provide a correct answer index from 0 to 3.\n"
            "8. Provide an accurate explanation.\n"
            "9. Do not contradict the correct answer.\n"
            "10. Avoid duplicate questions.\n"
            "11. Follow standard C++ rules.\n\n"

            "Return ONLY JSON in this format:\n"
            "{\n"
            "  \"questions\": [\n"
            "    {\n"
            "      \"question\": \"Question text\",\n"
            "      \"options\": [\"Option A\", \"Option B\", "
            "\"Option C\", \"Option D\"],\n"
            "      \"answer\": 0,\n"
            "      \"explanation\": \"Correct explanation\"\n"
            "    }\n"
            "  ]\n"
            "}\n\n"

            "The answer must be a zero-based index. "
            "Do not include markdown or extra text.";

        return askOllamaJSON(prompt);
    }

public:

    // --------------------------------------
    // GENERATE AND VERIFY COMPLETE QUIZ
    // --------------------------------------

    json generateQuiz(
        const string& topic,
        int requestedCount
    ) {
        if (topic.empty()) {
            throw runtime_error(
                "Please provide a quiz topic."
            );
        }

        if (requestedCount < 1 || requestedCount > 30) {
            throw runtime_error(
                "Quiz question count must be between 1 and 30."
            );
        }

        json acceptedQuestions = json::array();

        unordered_set<string> usedQuestions;

        const int maxAttempts = 6;
        int attempts = 0;

        while (
            acceptedQuestions.size() <
            static_cast<size_t>(requestedCount) &&
            attempts < maxAttempts
        ) {
            attempts++;

            int remaining = requestedCount -
                static_cast<int>(acceptedQuestions.size());

            try {
                json batch = generateBatch(topic, remaining);

                if (!batch.contains("questions") ||
                    !batch["questions"].is_array()) {
                    continue;
                }

                for (auto question : batch["questions"]) {

                    if (acceptedQuestions.size() >=
                        static_cast<size_t>(requestedCount)) {
                        break;
                    }

                    if (!validateQuestion(question)) {
                        continue;
                    }

                    string questionText =
                        question["question"].get<string>();

                    string normalized = questionText;

                    transform(
                        normalized.begin(),
                        normalized.end(),
                        normalized.begin(),
                        [](unsigned char c) {
                            return static_cast<char>(tolower(c));
                        }
                    );

                    if (usedQuestions.count(normalized)) {
                        continue;
                    }

                    if (!verifyQuestion(question, topic)) {
                        continue;
                    }

                    if (!validateQuestion(question)) {
                        continue;
                    }

                    usedQuestions.insert(normalized);
                    acceptedQuestions.push_back(question);
                }
            }
            catch (const exception& e) {
                cerr << "Quiz generation attempt "
                     << attempts << ": "
                     << e.what() << endl;
            }
        }

        if (acceptedQuestions.size() !=
            static_cast<size_t>(requestedCount)) {
            throw runtime_error(
                "Could not generate enough verified questions. "
                "Please try again with a simpler topic or fewer questions."
            );
        }

        return {
            {"questions", acceptedQuestions}
        };
    }
};

// ==========================================
// 3. NOTES GENERATOR
// ==========================================

class NotesGenerator : public AIService {
public:

    string generateNotes(
        const string& subject,
        const string& topic,
        const string& detail
    ) {
        string level = detail;

        for (char& ch : level) {
            ch = static_cast<char>(
                tolower(static_cast<unsigned char>(ch))
            );
        }

        string detailInstruction;

        if (level == "short") {
            detailInstruction =
                "Create short and concise notes with key points.";
        }
        else if (level == "detailed") {
            detailInstruction =
                "Create detailed notes with explanations and examples.";
        }
        else {
            detailInstruction =
                "Create medium-length notes in simple language.";
        }

        string prompt =
            "You are StudyGenie AI, an educational notes generator.\n"
            "Subject: " + subject + "\n"
            "Topic: " + topic + "\n\n" +
            detailInstruction +
            "\n\nUse clear headings, definitions, bullet points "
            "and examples where helpful. Keep the information accurate.";

        return askOllama(prompt);
    }
};

// ==========================================
// 4. MAIN SERVER
// ==========================================

int main() {
    httplib::Server server;

    ChatAssistant chatAssistant;
    QuizGenerator quizGenerator;
    NotesGenerator notesGenerator;

    // --------------------------------------
    // CORS
    // --------------------------------------

    server.set_default_headers({
      {"Access-Control-Allow-Origin", "http://127.0.0.1:5500"},
        {"Access-Control-Allow-Headers",
         "Content-Type, Authorization"},
        {"Access-Control-Allow-Methods",
         "GET, POST, OPTIONS"}
    });

    server.Options(
        R"(.*)",
        [](const httplib::Request&, httplib::Response& res) {
            res.status = 200;
        }
    );

    // --------------------------------------
    // HEALTH CHECK
    // --------------------------------------

    server.Get(
        "/",
        [](const httplib::Request&, httplib::Response& res) {
            res.set_content(
                "StudyGenie AI Backend is running!",
                "text/plain"
            );
        }
    );

    server.Get(
        "/health",
        [](const httplib::Request&, httplib::Response& res) {
            res.set_content(
                R"({"status":"running","model":"qwen3:1.7b"})",
                "application/json"
            );
        }
    );

    // --------------------------------------
    // CHAT API
    // --------------------------------------

    server.Post(
        "/api/chat",
        [&](const httplib::Request& req,
            httplib::Response& res) {

            try {
                json body = json::parse(req.body);

                string message = body.value("message", "");

                if (message.empty()) {
                    throw runtime_error(
                        "Message cannot be empty."
                    );
                }

                string reply = chatAssistant.chat(message);

                json response = {
                    {"reply", reply},
                    {"response", reply}
                };

                res.status = 200;

                res.set_content(
                    response.dump(),
                    "application/json"
                );
            }
            catch (const exception& e) {
                cerr << "Chat API error: "
                     << e.what() << endl;

                res.status = 500;

                res.set_content(
                    json({
                        {"error", e.what()}
                    }).dump(),
                    "application/json"
                );
            }
        }
    );

    // --------------------------------------
    // QUIZ API
    // --------------------------------------

    server.Post(
        "/api/quiz",
        [&](const httplib::Request& req,
            httplib::Response& res) {

            try {
                json body = json::parse(req.body);

                string topic = body.value("topic", "");
                int count = body.value("count", 5);

                json result =
                    quizGenerator.generateQuiz(topic, count);

                res.status = 200;

                res.set_content(
                    result.dump(),
                    "application/json"
                );
            }
            catch (const exception& e) {
                cerr << "Quiz API error: "
                     << e.what() << endl;

                res.status = 500;

                res.set_content(
                    json({
                        {"error", e.what()}
                    }).dump(),
                    "application/json"
                );
            }
        }
    );

    // --------------------------------------
    // NOTES API
    // --------------------------------------

    server.Post(
        "/api/notes",
        [&](const httplib::Request& req,
            httplib::Response& res) {

            try {
                json body = json::parse(req.body);

                string subject = body.value("subject", "");
                string topic = body.value("topic", "");
                string detail = body.value("detail", "medium");

                if (topic.empty()) {
                    throw runtime_error(
                        "Please provide a notes topic."
                    );
                }

                string notes = notesGenerator.generateNotes(
                    subject,
                    topic,
                    detail
                );

                json response = {
                    {"notes", notes},
                    {"content", notes}
                };

                res.status = 200;

                res.set_content(
                    response.dump(),
                    "application/json"
                );
            }
            catch (const exception& e) {
                cerr << "Notes API error: "
                     << e.what() << endl;

                res.status = 500;

                res.set_content(
                    json({
                        {"error", e.what()}
                    }).dump(),
                    "application/json"
                );
            }
        }
    );

    // --------------------------------------
    // START SERVER
    // --------------------------------------

    cout << "====================================" << endl;
    cout << "       STUDYGENIE AI BACKEND" << endl;
    cout << "====================================" << endl;

    cout << "AI Model: qwen3:1.7b" << endl;
    cout << "Ollama: http://127.0.0.1:11434" << endl;
    cout << "Backend: http://localhost:8080" << endl;

    cout << "Chat API: Ready" << endl;
    cout << "Quiz API: Ready" << endl;
    cout << "Notes API: Ready" << endl;

    cout << "Chat empty-response retry: Enabled" << endl;
    cout << "Quiz option validation: Enabled" << endl;
    cout << "Quiz answer verification: Enabled" << endl;
    cout << "Quiz explanation verification: Enabled" << endl;
    cout << "Quiz retry attempts: 6" << endl;
    cout << "Press CTRL+C to stop server." << endl;

    int port = 8080;
if (const char* envPort = std::getenv("PORT")) {
    port = std::stoi(envPort);
}

if (!server.listen("0.0.0.0", port)) {
        cerr << "Failed to start backend on port 8080."
             << endl;
        return 1;
    }

    return 0;
}
