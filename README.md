# Shalu AI

**A Personal AI Chat Workspace Built with Flask, LangChain and Groq**

Shalu AI is a personal AI chat application designed to provide an interactive conversational experience through a clean, responsive web interface. It uses LangChain and Groq to generate AI responses and SQLite to maintain conversation history locally.

## Application Preview

![Shalu AI Main Interface](screenshots/shalu-ai-home.webp)

### AI Conversation

![Shalu AI Conversation](screenshots/shalu-ai-conversation.png)

## Features

### AI Chat
- Groq-powered AI assistant with streamed responses.
- Conversation history stored locally using SQLite.
- Create, search, rename and delete conversations.
- Edit previous messages and regenerate responses.
- Regenerate the latest response and stop ongoing generation.

### User Experience
- Markdown rendering and syntax-highlighted code blocks.
- Copy individual code blocks or complete responses.
- Export conversations as Markdown files.
- Light, dark and system themes.
- Personalization and response preferences.
- Responsive desktop and mobile interface.

### Additional Capabilities
- Upload TXT, Markdown, CSV, PDF and DOCX documents for text-based questions.
- Browser-based speech-to-text.
- Optional text-to-speech functionality.

## Tech Stack

| Component | Technology |
|---|---|
| Backend | Python, Flask |
| AI Integration | LangChain |
| LLM Provider | Groq |
| AI Model | openai/gpt-oss-20b |
| Database | SQLite |
| Frontend | HTML, CSS, JavaScript |
| Version Control | Git, GitHub |

## Project Architecture

```text
AI_Chat_Interface/
│
├── app.py
├── requirements.txt
├── README.md
├── .env.example
├── .gitignore
├── run_windows.bat
│
├── templates/
│   └── index.html
│
└── static/
    ├── style.css
    └── script.js
```

- **app.py:** Flask backend, AI integration and database operations.
- **index.html:** Main chat interface.
- **style.css:** Application styling and responsive layouts.
- **script.js:** Chat interactions and frontend functionality.
- **requirements.txt:** Python dependencies.

## Installation and Setup

### Requirements
- Python 3.10 or later
- Groq API key
- Modern web browser (Chrome or Edge recommended)

### 1. Clone the repository

```bash
git clone https://github.com/Shalini-A-01/Shalu-AI.git
cd Shalu-AI
```

### 2. Create a virtual environment

```bash
python -m venv .venv
```

Activate it in Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

### 3. Install dependencies

```bash
python -m pip install -r requirements.txt
```

### 4. Configure environment variables

Create a `.env` file in the project root and add:

```env
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
```

Replace the placeholder with your own Groq API key.

**Never share or commit your `.env` file.**

### 5. Run the application

```bash
python app.py
```

### 6. Open in your browser

Visit:

http://127.0.0.1:5000

## Database

Shalu AI uses SQLite to store conversation history locally.

The database file is excluded from version control to protect local conversation data. Each local installation maintains its own database.

## Limitations

- Designed as a local, single-user application.
- Does not currently include account registration or multi-user authorization.
- No cloud synchronization.
- AI responses depend on Groq service availability, model limits and API usage.
- Voice features depend on browser support and permissions.
- Markdown rendering, syntax highlighting and web fonts use external CDNs and may require an internet connection.

## Future Improvements

- User authentication and account management.
- Cloud-based conversation synchronization.
- Additional AI model integrations.
- Improved document understanding.
- Deployment for online access.

## Author

**Shalini A**

Computer Science and Engineering Student

GitHub: [Shalini-A-01](https://github.com/Shalini-A-01)

---

*Built as a personal AI application project while learning Python, Flask, LangChain and LLM integration.*