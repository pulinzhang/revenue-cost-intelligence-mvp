# Revenue & Cost Intelligence - Next.js 全栈架构文档

## 项目概述

本项目采用 **Next.js 16 (App Router)** 架构，将前端和后端整合在同一个项目中。这是一个营收成本智能分析平台，支持多语言、用户认证、数据可视化等功能。

---

## 1. 项目整体结构

```
src/
├── app/                    # Next.js App Router (前端页面 + 后端API)
│   ├── (app)/              # 带布局的页面组
│   │   ├── dashboard/      # 仪表盘页面
│   │   ├── finance/        # 财务页面
│   │   └── entries/        # 条目管理页面
│   ├── api/                # 后端 API 路由
│   │   ├── auth/           # 认证 API (NextAuth)
│   │   ├── dashboard/      # 仪表盘数据 API
│   │   ├── finance/        # 财务数据 API
│   │   └── entries/        # 条目管理 API
│   ├── login/              # 登录页面
│   └── layout.tsx          # 根布局
├── components/             # React 组件
├── lib/                    # 核心库
│   ├── auth.ts             # 认证配置 (NextAuth)
│   ├── db.ts               # 数据库连接 (PostgreSQL)
│   ├── services/           # 业务逻辑层
│   ├── repositories/       # 数据访问层
│   ├── validators/         # 数据验证 (Zod)
│   ├── queries/            # 数据查询封装
│   └── i18n/               # 国际化
└── types/                  # TypeScript 类型定义
```

---

## 2. 前后端结合的方式

### A. Server Components (服务端组件) - 直接在后端渲染

服务端组件直接在服务器上渲染数据，减少客户端网络请求：

```typescript
// src/app/(app)/dashboard/page.tsx
export default async function DashboardPage({ searchParams }) {
  // 直接在服务端调用服务层获取数据
  const overview = await fetchDashboardOverview(filters);
  
  // 数据直接传递给客户端组件，无需 API 调用
  return <DashboardClient {...overview} />;
}
```

**特点**：
- 数据获取和渲染都在服务端完成
- 减少客户端网络请求
- 支持直接访问数据库

### B. API Routes (API 路由) - 传统后端接口

标准的 REST API 接口，支持客户端异步调用：

```typescript
// src/app/api/dashboard/summary/route.ts
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  // 验证用户身份
  if (!session?.user?.id) unauthorized();
  
  // 调用服务层处理业务逻辑
  const summary = await fetchDashboardSummary(params);
  
  return NextResponse.json({ summary });
}
```

### C. Service Layer (服务层) - 业务逻辑复用

服务层可以被 Server Component 直接调用，也可以被 API Route 调用：

```typescript
// src/lib/services/dashboard.service.ts
export async function fetchDashboardSummary(params: QueryParams) {
  // 调用数据访问层
  const data = await getSummaryFromDb(params);
  return processSummaryData(data);
}
```

---

## 3. 数据流架构

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENT (浏览器)                          │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│  │   Pages    │    │ Components  │    │   Hooks     │        │
│  └──────┬──────┘    └──────┬──────┘    └──────┬──────┘        │
└─────────┼─────────────────┼─────────────────┼─────────────────┘
          │                 │                 │
          ▼                 ▼                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                     SERVER (Node.js/Next.js)                    │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                   App Router                             │   │
│  │  ┌──────────────────┐    ┌─────────────────────────┐  │   │
│  │  │ Server Components │    │      API Routes         │  │   │
│  │  │ (直接调用服务层)   │    │   (/api/xxx/route.ts)   │  │   │
│  │  └────────┬─────────┘    └───────────┬─────────────┘  │   │
│  └───────────┼───────────────────────────┼───────────────┘   │
│              │                           │                    │
│              ▼                           ▼                    │
│  ┌───────────────────────────────────────────────────────┐   │
│  │              Service Layer (服务层)                    │   │
│  │   dashboard.service.ts  finance.service.ts  etc.    │   │
│  └─────────────────────────┬─────────────────────────────┘   │
│                            │                                  │
│                            ▼                                  │
│  ┌───────────────────────────────────────────────────────┐   │
│  │           Repository Layer (数据访问层)               │   │
│  │   entries.repo.ts  user.repo.ts  etc.                 │   │
│  └─────────────────────────┬─────────────────────────────┘   │
│                            │                                  │
└────────────────────────────┼──────────────────────────────────┘
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    DATABASE (PostgreSQL/Supabase)              │
│     users, entries, finance_records, dashboard_data 等表          │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. 认证系统

项目使用 **NextAuth.js** 实现多因素认证：

```typescript
// src/lib/auth.ts
export const authOptions: NextAuthOptions = {
  providers: [
    // Azure AD 企业登录
    AzureADProvider({
      clientId: env.azureAdClientId,
      clientSecret: env.azureAdClientSecret,
      tenantId: env.azureAdTenantId,
    }),
    // 本地账号密码登录
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        // 验证逻辑
      },
    }),
  ],
  session: { strategy: "jwt" },
};
```

**支持两种登录方式**：
1. **Azure AD** - 企业级 SSO 单点登录
2. **Credentials** - 本地邮箱/密码登录

---

## 5. 数据库连接

使用 **PostgreSQL** (通过 Supabase)：

```typescript
// src/lib/db.ts
return new Pool({
  connectionString: urlForPg.toString(),
  ssl: shouldUseSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});
```

---

## 6. 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | Next.js 16 (App Router) |
| 语言 | TypeScript |
| 数据库 | PostgreSQL (Supabase) |
| 认证 | NextAuth.js |
| 表单验证 | Zod |
| 样式 | Tailwind CSS v4 |
| 图表 | Recharts, AG Grid |
| 国际化 | 自定义 i18n 方案 |

---

## 7. 典型请求流程

### 方式一：直接渲染 (Server Component)

```
用户访问 /dashboard 
  → Server Component (page.tsx)
  → Service Layer (dashboardOverview.service.ts)
  → Repository (查询数据库)
  → 返回数据给 Client Component
  → 页面渲染完成
```

### 方式二：API 调用 (Client Component)

```
用户点击按钮 → Client Component
  → fetch('/api/entries/list')
  → API Route (route.ts)
  → Service Layer
  → Repository
  → 返回 JSON
  → 客户端更新状态
```

---

## 8. 环境变量

项目需要以下环境变量：

```env
# 数据库
DATABASE_URL=postgresql://...

# NextAuth
AUTH_SECRET=your-secret-key

# Azure AD (可选)
AZURE_AD_CLIENT_ID=
AZURE_AD_CLIENT_SECRET=
AZURE_AD_TENANT_ID=

# 应用
NEXT_PUBLIC_APP_NAME=Revenue & Cost Intelligence
```

---

## 9. 核心文件说明

### 页面文件
- `src/app/(app)/dashboard/page.tsx` - 仪表盘页面 (Server Component)
- `src/app/(app)/finance/page.tsx` - 财务页面
- `src/app/(app)/entries/page.tsx` - 条目管理页面
- `src/app/login/page.tsx` - 登录页面

### API 路由
- `src/app/api/auth/[...nextauth]/route.ts` - NextAuth 处理器
- `src/app/api/dashboard/summary/route.ts` - 仪表盘数据 API
- `src/app/api/finance/list/route.ts` - 财务列表 API
- `src/app/api/entries/list/route.ts` - 条目列表 API

### 核心库
- `src/lib/auth.ts` - 认证配置
- `src/lib/db.ts` - 数据库连接池
- `src/lib/services/*.service.ts` - 业务逻辑层
- `src/lib/repositories/*.repo.ts` - 数据访问层
- `src/lib/validators/*.schema.ts` - Zod 验证规则

---

## 10. 架构优势

1. **统一代码库** - 前后端在同一个项目中，维护成本低
2. **类型安全** - 全 TypeScript，共享类型定义
3. **灵活渲染** - Server/Client Components 自由选择
4. **快速部署** - Vercel 一键部署
5. **性能优化** - 服务端渲染减少首屏加载时间
