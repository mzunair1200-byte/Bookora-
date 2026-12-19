# 📚 Bookora — AI-Powered Bookstore & Agentic Tutor Platform

<p align="center">
  <img src="https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi" alt="FastAPI" />
  <img src="https://img.shields.io/badge/LangGraph-Agentic_AI-orange?style=for-the-badge" alt="LangGraph" />
  <img src="https://img.shields.io/badge/Model_Context_Protocol-MCP-blueviolet?style=for-the-badge" alt="MCP" />
  <img src="https://img.shields.io/badge/React_Native-Expo-blue?style=for-the-badge&logo=expo" alt="Expo" />
  <img src="https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

---

## 🌟 Overview

**Bookora** is a state-of-the-art, full-stack e-commerce book platform uniquely combined with an autonomous **AI Pedagogical Tutor Agent**. 

Beyond traditional book shopping, Bookora turns reading into an interactive learning journey. Readers can purchase programming & technical textbooks and immediately converse with an embedded AI Tutor equipped with **Model Context Protocol (MCP)** tools, **FAISS vector database retrieval**, **Tavily live web search**, and **LangGraph conversational memory checkpointing** streamed in real-time over WebSockets.

---

## ✨ Key Features

### 🛒 1. E-Commerce & Bookstore Engine
- **JWT Authentication & RBAC**: Secure user registration, login, profile updates, and role-based access control (Admin vs Customer).
- **Interactive Book Catalog**: Browse, filter by category, paginate, and search with case-insensitive title/author queries.
- **Detailed Book Overviews**: Cover artwork, stock inventory tracking, author info, pricing, and descriptions.
- **Cart & Order System**: Real-time shopping cart management, inventory verification, atomic order checkout, and chronological purchase history.
- **Admin Dashboard**: Manage inventory, add new titles to the catalog, and export structured book content for AI indexing.

### 🤖 2. Agentic AI Tutor System
- **LangGraph State Graph**: Directed cyclic execution graph coordinating user input, planning/intent routing, tool execution, and pedagogical response formulation.
- **Model Context Protocol (MCP)**: Custom `FastMCP` server running over standard I/O with dynamic async client tool binding.
- **Multi-Source Retrieval Routing**:
  - 📚 **Vector Search (FAISS + Sentence-Transformers)**: RAG over embedded technical books (*Learning React*, *Full Stack FastAPI/React/MongoDB*, *Natural Language Processing*).
  - 🌐 **Web Search (Tavily AI)**: Real-time search for latest programming documentation, bugfixes, and external tech queries.
  - 💬 **Casual Dialog Mode**: Zero-tool casual conversation handling without hallucinating retrieval errors.
- **Structured Pedagogical Responses**: Formatted output delivering step-by-step Socratic teaching explanations, reasoning logs, follow-up quiz questions, and feedback suggestions.
- **Real-Time Streaming WebSocket (`/ws/chat`)**: Multi-node status progression updates (`Planner` ➔ `mcp_server` ➔ `generate`) streamed live to the client.
- **Persistent Conversation Memory**: Stateful session restoration with `aiosqlite` and `AsyncSqliteSaver`.

---

## 🏗️ Architecture & Flow

```mermaid
flowchart TB
    subgraph Client["📱 Frontend (React Native / Expo Web)"]
        UI[User Interface & Chat]
    end

    subgraph Backend["⚡ FastAPI Backend"]
        REST[REST API Endpoints\n/auth, /books, /orders]
        WS[WebSocket Manager\n/ws/chat]
        Auth[JWT & OAuth2 Security]
    end

    subgraph Database["🗄️ Storage Layer"]
        PG[(PostgreSQL Database\nUsers, Books, Orders)]
        SQLite[(SQLite Checkpointer\nChat Memory)]
    end

    subgraph AIAgent["🧠 LangGraph AI Agent & MCP"]
        Planner[Planning & Intent Router\nLlama 3.3 70B via Groq]
        MCPClient[MCP Client Lifecycle Manager]
        MCPServer[FastMCP Server]
        FAISS[(FAISS Vector Store\nTextbook Embeddings)]
        Tavily[Tavily Web Search API]
        Generator[Pedagogical Response Node]
    end

    UI <-->|HTTP REST| REST
    UI <-->|WebSocket Stream| WS
    REST <--> Auth
    REST <--> PG
    WS <--> SQLite
    WS <--> Planner

    Planner -->|Casual Chat| Generator
    Planner -->|Search Needed| MCPClient
    MCPClient <-->|stdio RPC| MCPServer
    MCPServer -->|Vector Query| FAISS
    MCPServer -->|Web Query| Tavily
    MCPServer -->|Context Documents| Generator
    Generator -->|Structured JSON / Markdown| WS
```

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React Native, Expo SDK 54, React 19, React Navigation (Native Stack), Axios, Expo SecureStore, Expo Linear Gradient, React Native Web |
| **Backend** | Python 3.12+, FastAPI, Uvicorn, SQLAlchemy 2.0 (Async), asyncpg, Pydantic v2, Python-Jose (JWT), Passlib / Bcrypt |
| **AI & Agents** | LangGraph, LangChain, ChatGroq (`llama-3.3-70b-versatile`), Model Context Protocol (`mcp`), FAISS Vector Store, HuggingFace (`sentence-transformers/all-MiniLM-L6-v2`), Tavily Search, AsyncSqliteSaver |
| **Database** | PostgreSQL 15, SQLite 3 (Async session checkpointing) |
| **Infrastructure** | Docker, Docker Compose, Nginx |

---

## 📁 Repository Structure

```
Bookora/
├── Backend/
│   ├── ai_agent/
│   │   ├── Agent/
│   │   │   ├── graph_setup.py     # LangGraph StateGraph pipeline & tool wiring
│   │   │   ├── mcp_client.py      # Async stdio Model Context Protocol client
│   │   │   ├── mcp_server.py      # FastMCP server with FAISS & Tavily tools
│   │   │   ├── schemas.py         # Pydantic models (TutorResponse, RouterDecision, Agent_state)
│   │   │   └── tutor_agent.py     # Groq Llama 3.3 prompt engineering & execution logic
│   │   └── main.py                # Standalone CLI test harness for agent streaming
│   ├── api/
│   │   ├── core/                  # Security, JWT tokens, dependencies & settings
│   │   ├── db/                    # SQLAlchemy async engine, base model & session
│   │   ├── models/                # DB Models (User, Book, Order, OrderItem)
│   │   ├── schemas/               # Pydantic validation schemas
│   │   ├── auth.py                # Authentication routes (/register, /login, /me)
│   │   ├── books.py               # Book catalog & search routes
│   │   └── order.py               # Cart & checkout workflow routes
│   ├── chat_history/              # SQLite database for LangGraph thread checkpoints
│   ├── main.py                    # FastAPI application entrypoint & lifespan
│   ├── websocket.py               # WebSocket endpoint (/ws/chat) with live streaming
│   ├── Dockerfile                 # Backend container definition
│   ├── pyproject.toml             # Backend project dependencies
│   └── requirements.txt           # Pip dependency manifest
├── Frontend/
│   ├── src/
│   │   ├── api/                   # Axios API client & WebSocket URL resolver
│   │   ├── components/            # Reusable UI components (BookCard, Button, Input)
│   │   ├── context/               # React Context providers (AuthContext, CartContext)
│   │   ├── navigation/            # AppNavigator (Native Stack Navigation)
│   │   └── screens/               # Screen Views:
│   │       ├── HomeScreen.js           # Book discovery & catalog search
│   │       ├── BookDetailScreen.js     # Book info & add to cart
│   │       ├── CartScreen.js           # Shopping cart & checkout
│   │       ├── OrderHistoryScreen.js   # Order tracking
│   │       ├── ChatScreen.js           # Real-time AI Tutor streaming interface
│   │       ├── LoginScreen.js          # User sign-in
│   │       ├── RegisterScreen.js       # User sign-up (User / Admin)
│   │       └── AdminDashboardScreen.js # Admin book & inventory management
│   ├── App.js                     # Root Expo entry point
│   ├── Dockerfile                 # Multi-stage Expo Web build & Nginx hosting
│   ├── nginx.conf                 # Nginx web server routing
│   └── package.json               # Frontend dependencies & scripts
├── docker-compose.yml             # Full-stack composition (Postgres, Backend, Frontend)
└── README.md                      # Project documentation
```

---

## 🚀 Quick Start (Docker Compose)

The fastest way to spin up the complete Bookora ecosystem (Database + FastAPI Backend + Expo Web Frontend) is with Docker Compose:

### 1. Clone & Configure Environment
Create a `.env` file in the root directory:

```env
# AI Model & Search API Keys
GROQ_API=your_groq_api_key_here
TAVILY_KEY=your_tavily_api_key_here

# Security Secrets
SECRET_KEY=super_secure_jwt_secret_key_change_me
ADMIN_SECRET=admin_secret_key_for_admin_registration
```

### 2. Launch with Docker Compose
```bash
docker-compose up --build
```

### 3. Access Services
- 🌐 **Frontend Web App**: [http://localhost:3000](http://localhost:3000)
- ⚡ **Backend API & Swagger Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
- 🗄️ **PostgreSQL Database**: `localhost:5444` (`BOOKSTORE`)

---

## 💻 Manual Setup & Local Development

If you prefer to run services individually for local development:

### Prerequisites
- **Node.js** (v18+ or v20+) & **npm**
- **Python** (v3.12+)
- **PostgreSQL** running locally on port `5444` (or configure port in `.env`)

---

### Backend Setup

1. **Navigate to the Backend directory**:
   ```bash
   cd Backend
   ```

2. **Create & activate a virtual environment**:
   ```bash
   python -m venv .venv
   # Windows (PowerShell):
   .venv\Scripts\Activate.ps1
   # Linux / macOS:
   source .venv/bin/activate
   ```

3. **Install Dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure Environment Variables**:
   Create `Backend/.env`:
   ```env
   PROJECT_NAME="AI Bookstore"
   DATABASE_URL="postgresql+asyncpg://postgres:11223344@localhost:5444/BOOKSTORE"
   SECRET_KEY="SUPER_SECRET_KEY_CHANGE_ME"
   ADMIN_SECRET="ADMIN_SECRET_KEY"
   GROQ_API="your_groq_api_key"
   TAVILY_KEY="your_tavily_api_key"
   ```

5. **Start the Backend Server**:
   ```bash
   uvicorn main:app --reload --port 8000
   ```
   API Docs will be live at: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

---

### Frontend Setup

1. **Navigate to the Frontend directory**:
   ```bash
   cd Frontend
   ```

2. **Install Node Dependencies**:
   ```bash
   npm install
   ```

3. **Run the Application**:
   - **For Web Browser**:
     ```bash
     npm run web
     ```
   - **For Mobile (Expo Go App on iOS/Android)**:
     ```bash
     npm start
     ```
     *Scan the QR code with Expo Go on your mobile device.*

---

## 📡 API Reference & Endpoints

### 🔐 Authentication (`/auth`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/auth/register` | Register a customer or admin account | No |
| `POST` | `/auth/login` | Authenticate and obtain JWT bearer token | No |
| `POST` | `/auth/login` | OAuth2 compatible password form | No |
| `GET` | `/auth/me` | Fetch currently authenticated user profile | Bearer Token |
| `PUT` | `/auth/me` | Update user profile details | Bearer Token |

### 📖 Book Catalog (`/books`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/books/` | List books with search, category filtering & pagination | No |
| `GET` | `/books/{book_id}` | Retrieve full details of a specific book | No |
| `POST` | `/books/` | Add a new book to the store catalog | Admin Only |
| `GET` | `/books/export/raw`| Export raw textbook corpus for AI vector indexing | Admin Only |

### 🛍️ Cart & Orders (`/orders`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/orders/cart` | Add book to pending cart or increment quantity | Bearer Token |
| `POST` | `/orders/checkout` | Finalize pending cart into completed order | Bearer Token |
| `GET` | `/orders/history` | Retrieve user purchase and order history | Bearer Token |

### 💬 WebSocket AI Tutor (`/ws/chat`)
| Protocol | Endpoint | Query Param | Description |
|---|---|---|---|
| `WS` | `/ws/chat` | `?thread_id={id}` | Interactive streaming session with AI Tutor |

#### WebSocket Event Payloads:
```json
// Status Update Event (Streamed while thinking)
{
  "type": "status",
  "node": "Planner",
  "message": "Searching academic textbook reference corpus...",
  "metadata": { "search": true, "web_search": false, "vector_search": true }
}

// Response Event (Final response payload)
{
  "type": "response",
  "node": "generate",
  "thought_process": "User is asking about React hooks lifecycle...",
  "educational_response": "# Understanding useEffect\n\n`useEffect` is a React Hook that allows you to perform side effects in functional components...",
  "suggested_follow_ups": ["How does the dependency array affect re-renders?", "What is a cleanup function?"],
  "improvements": ["Would you like a code snippet showing a timer example?"]
}
```

---

## 🔒 Security & Best Practices
- Passwords securely hashed using `bcrypt`.
- JWT access tokens with configurable expiration (`ACCESS_TOKEN_EXPIRE_MINUTES`).
- Secure token storage using `expo-secure-store` on native devices and encrypted headers on web.
- Role-gated administration endpoints via dependency injection (`get_current_admin`).

---

## 👥 Authors & Contributions

Contributions, bug reports, and feature requests are welcome!
Feel free to open an issue or submit a pull request.
