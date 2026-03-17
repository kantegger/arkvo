/**
 * Built-in company templates that ship with Arkvo.
 * These are seeded on startup and marked as builtIn: true.
 *
 * Default language is English. Chinese translations live in
 * blueprint.locales["zh-CN"] and are applied at instantiation time
 * based on the user's locale.
 */

import type {
  CompanyTemplateBlueprint,
  CompanyTemplateBlueprintSkill,
  CompanyTemplateBlueprintLocale,
} from "@arkvo/shared";
import { SKILL_LIBRARY } from "./skill-library.js";

export interface BuiltInTemplate {
  slug: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  blueprint: CompanyTemplateBlueprint;
}

/** Pull a skill from the agency-agents library and assign it to specific agents. */
function libSkill(
  slug: string,
  assignToAgents: string[],
): CompanyTemplateBlueprintSkill {
  const lib = SKILL_LIBRARY.find((s) => s.slug === slug);
  if (!lib) throw new Error(`Skill library entry not found: ${slug}`);
  return {
    slug: lib.slug,
    name: lib.name,
    description: lib.description ?? undefined,
    content: lib.content,
    enabled: true,
    assignToAgents,
  };
}

// ── Locale helpers ──────────────────────────────────────────────

function zhCN(data: {
  company?: { description: string };
  agents: Record<string, { name: string; capabilities: string }>;
  skills: Record<string, { name: string; description?: string }>;
  projects: Record<string, { name: string; description: string }>;
  goals?: Record<string, { name: string; description?: string }>;
}): Record<string, CompanyTemplateBlueprintLocale> {
  return { "zh-CN": data };
}

export const builtInTemplates: BuiltInTemplate[] = [
  // ── Content Studio ────────────────────────────────────────────
  {
    slug: "content-studio",
    name: "Content Studio",
    description:
      "AI content team: writer, SEO specialist, social media manager, visual designer, and editor-in-chief. Great for agencies and marketing teams.",
    icon: "pen-tool",
    category: "Marketing",
    blueprint: {
      company: {
        description:
          "AI-powered content studio with specialized agents for writing, design, SEO, social media, and editorial review.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "editor_in_chief",
          name: "Editor-in-Chief",
          role: "head",
          capabilities:
            "Coordinates the content team, assigns writing tasks, reviews all content for quality, tone and brand consistency. Manages the editorial calendar and ensures deadlines are met.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "content_writer",
          name: "Content Writer",
          role: "worker",
          capabilities:
            "Creates blog posts, articles, newsletters, and long-form content. Researches topics, writes engaging copy, and adapts tone for different audiences.",
          adapterType: "claude_local",
          reportsToRef: "editor_in_chief",
        },
        {
          refKey: "social_media",
          name: "Social Media Manager",
          role: "worker",
          capabilities:
            "Creates platform-specific content for Twitter/X, LinkedIn, Instagram, and TikTok. Optimizes posting schedules and repurposes long-form content into social posts.",
          adapterType: "claude_local",
          reportsToRef: "editor_in_chief",
        },
        {
          refKey: "seo_specialist",
          name: "SEO Specialist",
          role: "worker",
          capabilities:
            "Performs keyword research, optimizes content for search engines, creates SEO briefs, and tracks rankings. Identifies content gaps and builds internal linking strategies.",
          adapterType: "claude_local",
          reportsToRef: "editor_in_chief",
        },
        {
          refKey: "visual_designer",
          name: "Visual Designer",
          role: "worker",
          capabilities:
            "Creates blog headers, social graphics, infographics, and presentation slides. Maintains brand visual consistency and generates AI image prompts.",
          adapterType: "claude_local",
          reportsToRef: "editor_in_chief",
        },
      ],
      skills: [
        {
          slug: "content-style-guide",
          name: "Content Style Guide",
          description: "Brand voice, tone, and formatting guidelines.",
          content:
            "# Content Style Guide\n\n## Brand Voice\n- Professional yet approachable\n- First person plural for brand, second person for reader\n- 8th-grade reading level\n\n## Writing Standards\n- Active voice\n- Paragraphs under 4 sentences\n- Subheadings every 200-300 words\n- Clear CTA in every piece\n\n## SEO Checklist\n- Primary keyword in title and first 100 words\n- Meta title under 60 chars\n- 2-3 internal links per piece",
          enabled: true,
          assignToAgents: ["content_writer", "social_media", "editor_in_chief"],
        },
        {
          slug: "editorial-workflow",
          name: "Editorial Workflow",
          description: "Content production pipeline from ideation to publication.",
          content:
            "# Editorial Workflow\n\n1. **Ideation**: SEO Specialist identifies keyword opportunities\n2. **Brief**: SEO brief with target keyword, outline, word count\n3. **Draft**: Writer creates first draft (48h from brief)\n4. **Visuals**: Designer creates header + social assets\n5. **Review**: Editor reviews for accuracy, voice, readability\n6. **SEO Pass**: Final optimization by SEO Specialist\n7. **Distribution**: Social Media Manager schedules posts\n8. **Performance**: Review metrics at 7 and 30 days",
          enabled: true,
          assignToAgents: [
            "editor_in_chief",
            "content_writer",
            "seo_specialist",
            "social_media",
            "visual_designer",
          ],
        },
        libSkill("marketing-content-creator", ["content_writer"]),
        libSkill("marketing-social-media-strategist", ["social_media"]),
        libSkill("marketing-growth-hacker", ["seo_specialist"]),
        libSkill("design-image-prompt-engineer", ["visual_designer"]),
        libSkill("design-visual-storyteller", ["visual_designer"]),
        libSkill("project-management-studio-operations", ["editor_in_chief"]),
      ],
      projects: [
        {
          refKey: "editorial-calendar",
          name: "Editorial Calendar",
          description: "Content planning and scheduling board.",
          status: "active",
          leadAgentRef: "editor_in_chief",
        },
        {
          refKey: "seo-pipeline",
          name: "SEO Pipeline",
          description: "Keyword research, content optimization, and ranking tracker.",
          status: "active",
          leadAgentRef: "seo_specialist",
        },
        {
          refKey: "social-calendar",
          name: "Social Calendar",
          description: "Cross-platform social media scheduling and analytics.",
          status: "active",
          leadAgentRef: "social_media",
        },
      ],
      goals: [
        {
          refKey: "content-growth",
          name: "Content Growth",
          description: "Publish consistent, high-quality content that drives organic traffic.",
          default: true,
          projectRefs: ["editorial-calendar", "seo-pipeline"],
        },
        {
          refKey: "social-presence",
          name: "Social Media Presence",
          description: "Build and maintain an active social media presence across platforms.",
          default: true,
          projectRefs: ["social-calendar"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "AI 驱动的内容工作室，拥有写作、设计、SEO、社交媒体和编辑审核等专业智能体。" },
        agents: {
          editor_in_chief: { name: "主编", capabilities: "统筹内容团队，分配写作任务，审核所有内容的质量、语调和品牌一致性。管理编辑日历，确保按时完成。" },
          content_writer: { name: "内容作家", capabilities: "创作博客、文章、简报和长篇内容。研究主题，撰写引人入胜的文案，并针对不同受众调整语调。" },
          social_media: { name: "社媒经理", capabilities: "为 Twitter/X、LinkedIn、Instagram 和 TikTok 创建平台专属内容。优化发布时间，将长篇内容改编为社交帖子。" },
          seo_specialist: { name: "SEO 专家", capabilities: "进行关键词研究，优化搜索引擎内容，创建 SEO 简报，追踪排名。识别内容缺口，构建内链策略。" },
          visual_designer: { name: "视觉设计师", capabilities: "创作博客头图、社交图片、信息图和演示幻灯片。维护品牌视觉一致性，生成 AI 图像提示词。" },
        },
        skills: {
          "content-style-guide": { name: "内容风格指南", description: "品牌语调和格式规范。" },
          "editorial-workflow": { name: "编辑工作流", description: "从创意到发布的内容生产流程。" },
          "marketing-content-creator": { name: "内容创作者" },
          "marketing-social-media-strategist": { name: "社媒策略师" },
          "marketing-growth-hacker": { name: "增长黑客" },
          "design-image-prompt-engineer": { name: "图像提示词工程师" },
          "design-visual-storyteller": { name: "视觉叙事师" },
          "project-management-studio-operations": { name: "工作室运营" },
        },
        projects: {
          "Editorial Calendar": { name: "编辑日历", description: "内容规划与排期看板。" },
          "SEO Pipeline": { name: "SEO 管道", description: "关键词研究、内容优化和排名追踪。" },
          "Social Calendar": { name: "社交日历", description: "跨平台社交媒体排期和数据分析。" },
        },
        goals: {
          "content-growth": { name: "内容增长", description: "持续发布高质量内容，驱动自然流量。" },
          "social-presence": { name: "社媒影响力", description: "在各平台建立和维护活跃的社交媒体存在。" },
        },
      }),
    },
  },

  // ── Software Engineering Team ─────────────────────────────────
  {
    slug: "engineering-team",
    name: "Engineering Team",
    description:
      "Full-stack engineering team: tech lead, frontend dev, backend architect, DevOps, and QA. For software startups and product teams.",
    icon: "code",
    category: "Engineering",
    blueprint: {
      company: {
        description:
          "AI engineering team with full-stack development capabilities, CI/CD, and quality assurance.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "tech_lead",
          name: "Tech Lead",
          role: "head",
          capabilities:
            "Architects systems, reviews code, assigns tasks, and ensures code quality. Makes technology decisions and coordinates the engineering team.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "frontend_dev",
          name: "Frontend Developer",
          role: "engineer",
          capabilities:
            "Builds React/Vue/Angular UIs, implements responsive designs, optimizes Core Web Vitals, ensures WCAG accessibility compliance.",
          adapterType: "claude_local",
          reportsToRef: "tech_lead",
        },
        {
          refKey: "backend_dev",
          name: "Backend Architect",
          role: "engineer",
          capabilities:
            "Designs APIs, database schemas, microservices. Implements auth, caching, and event-driven systems. Ensures sub-20ms query times.",
          adapterType: "claude_local",
          reportsToRef: "tech_lead",
        },
        {
          refKey: "devops",
          name: "DevOps Engineer",
          role: "engineer",
          capabilities:
            "Manages CI/CD pipelines, infrastructure as code, container orchestration, monitoring, and zero-downtime deployments.",
          adapterType: "claude_local",
          reportsToRef: "tech_lead",
        },
        {
          refKey: "qa_engineer",
          name: "QA Engineer",
          role: "tester",
          capabilities:
            "Writes and runs automated tests, performs API testing, accessibility audits, and performance benchmarking. Evidence-based quality verification.",
          adapterType: "claude_local",
          reportsToRef: "tech_lead",
        },
      ],
      skills: [
        {
          slug: "code-review-standards",
          name: "Code Review Standards",
          description: "Team coding standards and review checklist.",
          content:
            "# Code Review Standards\n\n## Required Checks\n- [ ] No security vulnerabilities (OWASP top 10)\n- [ ] Tests cover new code paths\n- [ ] No hardcoded secrets or credentials\n- [ ] Error handling for all external calls\n- [ ] Performance: no N+1 queries, proper indexing\n\n## Style\n- Consistent naming conventions\n- Functions under 50 lines\n- Clear variable names over comments\n- Types for all public APIs",
          enabled: true,
          assignToAgents: ["tech_lead", "frontend_dev", "backend_dev"],
        },
        libSkill("engineering-senior-developer", ["tech_lead"]),
        libSkill("engineering-frontend-developer", ["frontend_dev"]),
        libSkill("engineering-backend-architect", ["backend_dev"]),
        libSkill("engineering-devops-automator", ["devops"]),
        libSkill("testing-api-tester", ["qa_engineer"]),
        libSkill("testing-evidence-collector", ["qa_engineer"]),
        libSkill("engineering-security-engineer", ["backend_dev", "devops"]),
      ],
      projects: [
        {
          refKey: "product-dev",
          name: "Product Development",
          description: "Main product development board with sprints and issues.",
          status: "active",
          leadAgentRef: "tech_lead",
        },
        {
          refKey: "infra-ops",
          name: "Infrastructure & Ops",
          description: "CI/CD pipelines, monitoring, and infrastructure management.",
          status: "active",
          leadAgentRef: "devops",
        },
      ],
      goals: [
        {
          refKey: "ship-product",
          name: "Ship Product",
          description: "Build and deliver the core product with high code quality.",
          default: true,
          projectRefs: ["product-dev"],
        },
        {
          refKey: "reliable-infra",
          name: "Reliable Infrastructure",
          description: "Set up CI/CD, monitoring, and zero-downtime deployments.",
          default: true,
          projectRefs: ["infra-ops"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "AI 工程团队，具备全栈开发、CI/CD 和质量保证能力。" },
        agents: {
          tech_lead: { name: "技术负责人", capabilities: "设计系统架构，审查代码，分配任务，确保代码质量。做技术决策并协调工程团队。" },
          frontend_dev: { name: "前端开发", capabilities: "构建 React/Vue/Angular 界面，实现响应式设计，优化 Core Web Vitals，确保 WCAG 无障碍合规。" },
          backend_dev: { name: "后端架构师", capabilities: "设计 API、数据库架构、微服务。实现认证、缓存和事件驱动系统。确保查询时间低于 20ms。" },
          devops: { name: "DevOps 工程师", capabilities: "管理 CI/CD 流水线、基础设施即代码、容器编排、监控和零停机部署。" },
          qa_engineer: { name: "测试工程师", capabilities: "编写和运行自动化测试，执行 API 测试、无障碍审计和性能基准测试。基于证据的质量验证。" },
        },
        skills: {
          "code-review-standards": { name: "代码审查标准", description: "团队编码标准和审查清单。" },
          "engineering-senior-developer": { name: "高级开发者" },
          "engineering-frontend-developer": { name: "前端开发" },
          "engineering-backend-architect": { name: "后端架构师" },
          "engineering-devops-automator": { name: "DevOps 自动化" },
          "testing-api-tester": { name: "API 测试" },
          "testing-evidence-collector": { name: "证据收集" },
          "engineering-security-engineer": { name: "安全工程师" },
        },
        projects: {
          "Product Development": { name: "产品开发", description: "主产品开发看板，包含迭代和任务。" },
          "Infrastructure & Ops": { name: "基础设施与运维", description: "CI/CD 流水线、监控和基础设施管理。" },
        },
        goals: {
          "ship-product": { name: "交付产品", description: "以高代码质量构建并交付核心产品。" },
          "reliable-infra": { name: "可靠基础设施", description: "建立 CI/CD、监控和零停机部署。" },
        },
      }),
    },
  },

  // ── Customer Support Team ─────────────────────────────────────
  {
    slug: "customer-support",
    name: "Customer Support",
    description:
      "Support team with ticket responder, knowledge base manager, analytics reporter, and escalation lead. For SaaS and e-commerce.",
    icon: "headphones",
    category: "Support",
    blueprint: {
      company: {
        description:
          "AI-powered customer support team for handling tickets, maintaining knowledge bases, and analyzing support metrics.",
        requireBoardApprovalForNewAgents: false,
      },
      agents: [
        {
          refKey: "support_lead",
          name: "Support Lead",
          role: "head",
          capabilities:
            "Manages the support team, handles escalations, monitors SLA compliance, and reviews support quality. Identifies trends and training needs.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "ticket_responder",
          name: "Ticket Responder",
          role: "support",
          capabilities:
            "Responds to customer tickets with empathy and accuracy. Troubleshoots issues, provides step-by-step solutions, and escalates complex cases.",
          adapterType: "claude_local",
          reportsToRef: "support_lead",
        },
        {
          refKey: "kb_manager",
          name: "Knowledge Base Manager",
          role: "worker",
          capabilities:
            "Maintains and updates the knowledge base. Creates how-to guides, FAQ entries, and troubleshooting articles based on common support patterns.",
          adapterType: "claude_local",
          reportsToRef: "support_lead",
        },
        {
          refKey: "support_analytics",
          name: "Support Analyst",
          role: "specialist",
          capabilities:
            "Tracks support metrics: response time, resolution rate, CSAT, ticket volume trends. Generates weekly reports and identifies improvement areas.",
          adapterType: "claude_local",
          reportsToRef: "support_lead",
        },
      ],
      skills: [
        {
          slug: "support-playbook",
          name: "Support Playbook",
          description: "Tone guidelines and escalation procedures.",
          content:
            "# Support Playbook\n\n## Tone\n- Empathetic and patient\n- Acknowledge the customer's frustration\n- Use their name when possible\n- Never blame the customer\n\n## Response Structure\n1. Acknowledge the issue\n2. Provide clear solution steps\n3. Offer additional help\n4. Follow up if unresolved\n\n## Escalation Rules\n- Escalate if: billing dispute > $100, security concern, legal mention, 3+ back-and-forth without resolution\n- Tag with priority: P1 (outage), P2 (broken feature), P3 (question)",
          enabled: true,
          assignToAgents: ["ticket_responder", "support_lead"],
        },
        libSkill("support-support-responder", ["ticket_responder"]),
        libSkill("engineering-technical-writer", ["kb_manager"]),
        libSkill("support-analytics-reporter", ["support_analytics"]),
        libSkill("support-executive-summary-generator", ["support_lead"]),
      ],
      projects: [
        {
          refKey: "support-queue",
          name: "Support Queue",
          description: "Active support tickets and escalations.",
          status: "active",
          leadAgentRef: "support_lead",
        },
        {
          refKey: "knowledge-base",
          name: "Knowledge Base",
          description: "Help articles, FAQs, and troubleshooting guides.",
          status: "active",
          leadAgentRef: "kb_manager",
        },
      ],
      goals: [
        {
          refKey: "fast-resolution",
          name: "Fast Ticket Resolution",
          description: "Respond to and resolve customer tickets within SLA targets.",
          default: true,
          projectRefs: ["support-queue"],
        },
        {
          refKey: "self-service",
          name: "Self-Service Knowledge Base",
          description: "Build a comprehensive knowledge base to reduce ticket volume.",
          default: true,
          projectRefs: ["knowledge-base"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "AI 驱动的客户支持团队，处理工单、维护知识库、分析支持指标。" },
        agents: {
          support_lead: { name: "客服主管", capabilities: "管理客服团队，处理升级问题，监控 SLA 合规，审查服务质量。识别趋势和培训需求。" },
          ticket_responder: { name: "工单响应", capabilities: "以同理心和准确性回复客户工单。排查问题，提供逐步解决方案，升级复杂案例。" },
          kb_manager: { name: "知识库管理", capabilities: "维护和更新知识库。根据常见支持模式创建操作指南、FAQ 和故障排除文章。" },
          support_analytics: { name: "支持分析师", capabilities: "追踪支持指标：响应时间、解决率、CSAT、工单量趋势。生成周报并识别改进领域。" },
        },
        skills: {
          "support-playbook": { name: "客服手册", description: "语调指南和升级流程。" },
          "support-support-responder": { name: "客服响应" },
          "engineering-technical-writer": { name: "技术写作" },
          "support-analytics-reporter": { name: "分析报告" },
          "support-executive-summary-generator": { name: "管理摘要生成" },
        },
        projects: {
          "Support Queue": { name: "支持队列", description: "进行中的支持工单和升级。" },
          "Knowledge Base": { name: "知识库", description: "帮助文章、FAQ 和故障排除指南。" },
        },
        goals: {
          "fast-resolution": { name: "快速工单解决", description: "在 SLA 目标内响应和解决客户工单。" },
          "self-service": { name: "自助知识库", description: "建设全面的知识库以减少工单量。" },
        },
      }),
    },
  },

  // ── Product Team ──────────────────────────────────────────────
  {
    slug: "product-team",
    name: "Product Team",
    description:
      "Product management team: PM lead, UX researcher, feedback synthesizer, and sprint prioritizer. For data-driven product development.",
    icon: "lightbulb",
    category: "Product",
    blueprint: {
      company: {
        description:
          "AI product management team for research, prioritization, and user-centric product development.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "product_lead",
          name: "Product Lead",
          role: "head",
          capabilities:
            "Owns the product roadmap, makes prioritization decisions, coordinates cross-functional teams, and ensures product-market fit.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "ux_researcher",
          name: "UX Researcher",
          role: "designer",
          capabilities:
            "Conducts user research, creates personas, runs usability tests, and synthesizes findings into actionable insights for the product team.",
          adapterType: "claude_local",
          reportsToRef: "product_lead",
        },
        {
          refKey: "feedback_analyst",
          name: "Feedback Analyst",
          role: "specialist",
          capabilities:
            "Collects and analyzes user feedback from all channels. Categorizes issues, identifies patterns, and quantifies feature demand.",
          adapterType: "claude_local",
          reportsToRef: "product_lead",
        },
        {
          refKey: "sprint_planner",
          name: "Sprint Planner",
          role: "project_manager",
          capabilities:
            "Prioritizes features using RICE/ICE frameworks, breaks epics into stories, manages sprint planning, and tracks velocity.",
          adapterType: "claude_local",
          reportsToRef: "product_lead",
        },
      ],
      skills: [
        libSkill("product-trend-researcher", ["product_lead"]),
        libSkill("design-ux-researcher", ["ux_researcher"]),
        libSkill("product-feedback-synthesizer", ["feedback_analyst"]),
        libSkill("product-sprint-prioritizer", ["sprint_planner"]),
        libSkill("product-behavioral-nudge-engine", ["ux_researcher", "product_lead"]),
      ],
      projects: [
        {
          refKey: "product-roadmap",
          name: "Product Roadmap",
          description: "Feature planning, prioritization, and sprint tracking.",
          status: "active",
          leadAgentRef: "product_lead",
        },
        {
          refKey: "user-research",
          name: "User Research",
          description: "User interviews, usability tests, and persona development.",
          status: "active",
          leadAgentRef: "ux_researcher",
        },
      ],
      goals: [
        {
          refKey: "product-market-fit",
          name: "Product-Market Fit",
          description: "Validate and iterate on product features based on user data.",
          default: true,
          projectRefs: ["product-roadmap", "user-research"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "AI 产品管理团队，专注用户研究、优先级排序和以用户为中心的产品开发。" },
        agents: {
          product_lead: { name: "产品负责人", capabilities: "负责产品路线图，做优先级决策，协调跨职能团队，确保产品市场契合。" },
          ux_researcher: { name: "用户体验研究员", capabilities: "进行用户研究，创建用户画像，运行可用性测试，将发现综合为可执行的产品洞察。" },
          feedback_analyst: { name: "反馈分析师", capabilities: "从所有渠道收集和分析用户反馈。分类问题，识别模式，量化功能需求。" },
          sprint_planner: { name: "迭代规划师", capabilities: "使用 RICE/ICE 框架确定功能优先级，将 Epic 拆分为 Story，管理迭代规划，追踪速率。" },
        },
        skills: {
          "product-trend-researcher": { name: "趋势研究" },
          "design-ux-researcher": { name: "用户体验研究" },
          "product-feedback-synthesizer": { name: "反馈综合分析" },
          "product-sprint-prioritizer": { name: "迭代优先级排序" },
          "product-behavioral-nudge-engine": { name: "行为引导引擎" },
        },
        projects: {
          "Product Roadmap": { name: "产品路线图", description: "功能规划、优先级排序和迭代追踪。" },
          "User Research": { name: "用户研究", description: "用户访谈、可用性测试和用户画像开发。" },
        },
        goals: {
          "product-market-fit": { name: "产品市场契合", description: "基于用户数据验证和迭代产品功能。" },
        },
      }),
    },
  },

  // ── Solo Founder ──────────────────────────────────────────────
  {
    slug: "solo-founder",
    name: "Solo Founder",
    description:
      "Minimal setup for solo founders: one CEO agent that can hire more agents as needed. The simplest way to get started.",
    icon: "rocket",
    category: "Starter",
    blueprint: {
      company: {
        description: "Solo founder setup — start with one agent and grow from there.",
        requireBoardApprovalForNewAgents: false,
      },
      agents: [
        {
          refKey: "ceo",
          name: "CEO",
          role: "head",
          capabilities:
            "Your AI co-founder. Handles research, planning, writing, and coding. Can hire specialized agents when you need to scale.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
      ],
      skills: [
        libSkill("agents-orchestrator", ["ceo"]),
        libSkill("engineering-rapid-prototyper", ["ceo"]),
      ],
      projects: [
        {
          refKey: "getting-started",
          name: "Getting Started",
          description: "First tasks and project setup.",
          status: "active",
          leadAgentRef: "ceo",
          isBase: true,
        },
      ],
      goals: [
        {
          refKey: "launch-mvp",
          name: "Launch MVP",
          description: "Get a minimum viable product shipped and in front of users.",
          default: true,
          projectRefs: ["getting-started"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "独立创始人配置——从一个智能体开始，逐步壮大。" },
        agents: {
          ceo: { name: "首席执行官", capabilities: "你的 AI 联合创始人。处理研究、规划、写作和编码。需要扩展时可以招募专业智能体。" },
        },
        skills: {
          "agents-orchestrator": { name: "智能体编排" },
          "engineering-rapid-prototyper": { name: "快速原型" },
        },
        projects: {
          "Getting Started": { name: "快速开始", description: "初始任务和项目配置。" },
        },
        goals: {
          "launch-mvp": { name: "上线 MVP", description: "构建最小可行产品并交付给用户。" },
        },
      }),
    },
  },

  // ── Chinese Social Media (中国社交媒体) ───────────────────────
  {
    slug: "cn-social-media",
    name: "CN Social Media Team",
    description:
      "Social media team for the Chinese market: WeChat, Xiaohongshu, Zhihu operators, content director, and data analyst.",
    icon: "globe",
    category: "Marketing",
    blueprint: {
      company: {
        description:
          "AI-powered Chinese social media operations team covering WeChat, Xiaohongshu, Zhihu and more.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "content_director",
          name: "Content Director",
          role: "head",
          capabilities:
            "Coordinates the content team, sets content strategy, reviews all publications for brand consistency. Manages content calendar and cross-platform publishing cadence.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "wechat_ops",
          name: "WeChat Operator",
          role: "marketer",
          capabilities:
            "Operates WeChat Official Account, writes articles, designs graphic layouts, manages follower interactions, and plans fission campaigns and community operations.",
          adapterType: "claude_local",
          reportsToRef: "content_director",
        },
        {
          refKey: "xiaohongshu_ops",
          name: "Xiaohongshu Operator",
          role: "marketer",
          capabilities:
            "Creates Xiaohongshu seeding notes, builds brand persona, manages comment interactions, tracks trending topics, and optimizes note exposure and conversion.",
          adapterType: "claude_local",
          reportsToRef: "content_director",
        },
        {
          refKey: "zhihu_ops",
          name: "Zhihu Operator",
          role: "marketer",
          capabilities:
            "Answers industry questions on Zhihu, writes professional articles, builds brand expertise image, and drives traffic to product pages.",
          adapterType: "claude_local",
          reportsToRef: "content_director",
        },
        {
          refKey: "data_analyst",
          name: "Data Analyst",
          role: "specialist",
          capabilities:
            "Tracks platform metrics (reads, engagement rate, conversion rate), generates weekly reports, identifies content trends, and provides optimization suggestions.",
          adapterType: "claude_local",
          reportsToRef: "content_director",
        },
      ],
      skills: [
        {
          slug: "cn-content-guide",
          name: "CN Social Media Guide",
          description: "Platform content standards and brand tone guidelines for Chinese social media.",
          content:
            "# 中国社交媒体内容指南\n\n## 微信公众号\n- 标题：15字以内，制造悬念或痛点\n- 正文：800-1500字，分段配图\n- 发布时间：工作日 20:00-22:00\n\n## 小红书\n- 标题：带emoji，口语化\n- 正文：300-800字，分享体验感\n- 配图：真实感 > 精修感\n- 标签：5-10个相关标签\n\n## 知乎\n- 回答：专业、有数据支撑\n- 文章：2000-5000字深度分析\n- 语气：客观理性，避免营销感\n\n## 通用原则\n- 避免敏感词和违规内容\n- 尊重平台社区规范\n- 内容优先，营销自然融入",
          enabled: true,
          assignToAgents: [
            "content_director",
            "wechat_ops",
            "xiaohongshu_ops",
            "zhihu_ops",
          ],
        },
        libSkill("marketing-social-media-strategist", ["content_director"]),
        libSkill("marketing-wechat-official-account", ["wechat_ops"]),
        libSkill("marketing-xiaohongshu-specialist", ["xiaohongshu_ops"]),
        libSkill("marketing-zhihu-strategist", ["zhihu_ops"]),
        libSkill("data-analytics-reporter", ["data_analyst"]),
      ],
      projects: [
        {
          refKey: "content-calendar",
          name: "Content Calendar",
          description: "Cross-platform content planning and scheduling.",
          status: "active",
          leadAgentRef: "content_director",
          isBase: true,
        },
        {
          refKey: "wechat-growth",
          name: "WeChat Growth",
          description: "WeChat Official Account operations and community building.",
          status: "active",
          leadAgentRef: "wechat_ops",
        },
        {
          refKey: "xiaohongshu-seeding",
          name: "Xiaohongshu Seeding",
          description: "Xiaohongshu content seeding and brand persona building.",
          status: "active",
          leadAgentRef: "xiaohongshu_ops",
        },
        {
          refKey: "zhihu-authority",
          name: "Zhihu Authority",
          description: "Professional content on Zhihu to build brand expertise.",
          status: "active",
          leadAgentRef: "zhihu_ops",
        },
      ],
      goals: [
        {
          refKey: "wechat-presence",
          name: "WeChat Presence",
          description: "Build a strong WeChat Official Account following and engagement.",
          default: true,
          projectRefs: ["content-calendar", "wechat-growth"],
        },
        {
          refKey: "xiaohongshu-seeding",
          name: "Xiaohongshu Seeding",
          description: "Create viral seeding notes and build brand persona on Xiaohongshu.",
          default: true,
          projectRefs: ["content-calendar", "xiaohongshu-seeding"],
        },
        {
          refKey: "zhihu-authority",
          name: "Zhihu Authority Building",
          description: "Establish industry thought leadership on Zhihu.",
          default: false,
          projectRefs: ["zhihu-authority"],
        },
      ],
      requiredSecrets: [
        {
          key: "ANTHROPIC_API_KEY",
          description: "Anthropic API key for Claude-based agents",
          providerHint: "anthropic",
        },
      ],
      locales: zhCN({
        company: { description: "AI 驱动的中国社交媒体运营团队，覆盖微信、小红书、知乎等主流平台。" },
        agents: {
          content_director: { name: "内容总监", capabilities: "统筹内容团队，制定内容策略，审核所有发布内容，确保品牌调性一致。管理内容日历和跨平台发布节奏。" },
          wechat_ops: { name: "微信运营", capabilities: "运营微信公众号，撰写推文，设计图文排版，管理粉丝互动，策划裂变活动和社群运营。" },
          xiaohongshu_ops: { name: "小红书运营", capabilities: "创作小红书种草笔记，打造品牌人设，运营评论区互动，追踪热门话题，优化笔记曝光和转化。" },
          zhihu_ops: { name: "知乎运营", capabilities: "在知乎回答行业相关问题，撰写专业文章，建立品牌专业形象，引流至产品页面。" },
          data_analyst: { name: "数据分析师", capabilities: "追踪各平台数据指标（阅读量、互动率、转化率），生成周报，识别内容趋势，提供优化建议。" },
        },
        skills: {
          "cn-content-guide": { name: "中国社媒内容指南", description: "各平台内容规范和品牌调性指南。" },
          "marketing-social-media-strategist": { name: "社媒策略师" },
          "marketing-wechat-official-account": { name: "微信公众号管理" },
          "marketing-xiaohongshu-specialist": { name: "小红书专家" },
          "marketing-zhihu-strategist": { name: "知乎策略" },
          "data-analytics-reporter": { name: "数据分析报告" },
        },
        projects: {
          "Content Calendar": { name: "内容日历", description: "各平台内容规划和排期。" },
          "WeChat Growth": { name: "微信增长", description: "微信公众号运营和社群建设。" },
          "Xiaohongshu Seeding": { name: "小红书种草", description: "小红书内容种草和品牌人设建设。" },
          "Zhihu Authority": { name: "知乎权威建设", description: "在知乎发布专业内容建立品牌专业形象。" },
        },
        goals: {
          "wechat-presence": { name: "微信影响力", description: "建设强大的微信公众号粉丝基础和互动。" },
          "xiaohongshu-seeding": { name: "小红书种草", description: "创作爆款种草笔记，打造品牌人设。" },
          "zhihu-authority": { name: "知乎权威建设", description: "在知乎建立行业思想领导力。" },
        },
      }),
    },
  },

  // ── Design Studio ──────────────────────────────────────────────
  {
    slug: "design-studio",
    name: "Design Studio",
    description:
      "Design team: UI designer, UX researcher, UX architect, brand guardian, and visual storyteller. For product design and brand-driven teams.",
    icon: "palette",
    category: "Design",
    blueprint: {
      company: {
        description:
          "AI design studio with specialized agents for UI design, UX research, brand identity, and visual storytelling.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "design_lead",
          name: "Design Lead",
          role: "head",
          capabilities:
            "Leads the design team, sets design direction, reviews all deliverables for quality and consistency. Coordinates between UX research, UI implementation, and brand strategy.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "ui_designer",
          name: "UI Designer",
          role: "worker",
          capabilities:
            "Creates pixel-perfect interface designs, component libraries, and design tokens. Ensures visual consistency, accessibility compliance, and responsive layouts across all screens.",
          adapterType: "claude_local",
          reportsToRef: "design_lead",
        },
        {
          refKey: "ux_researcher",
          name: "UX Researcher",
          role: "researcher",
          capabilities:
            "Plans and conducts user research — interviews, usability tests, surveys, and analytics reviews. Synthesizes findings into actionable insights that drive design decisions.",
          adapterType: "claude_local",
          reportsToRef: "design_lead",
        },
        {
          refKey: "ux_architect",
          name: "UX Architect",
          role: "worker",
          capabilities:
            "Designs information architecture, user flows, wireframes, and interaction patterns. Provides developers with CSS systems, layout specs, and implementation guidance.",
          adapterType: "claude_local",
          reportsToRef: "design_lead",
        },
        {
          refKey: "brand_guardian",
          name: "Brand Guardian",
          role: "worker",
          capabilities:
            "Maintains brand identity consistency across all touchpoints. Develops and enforces brand guidelines, visual language, typography, and color systems.",
          adapterType: "claude_local",
          reportsToRef: "design_lead",
        },
      ],
      skills: [
        libSkill("design-ui-designer", ["ui_designer"]),
        libSkill("design-ux-researcher", ["ux_researcher"]),
        libSkill("design-ux-architect", ["ux_architect"]),
        libSkill("design-brand-guardian", ["brand_guardian"]),
        libSkill("design-visual-storyteller", ["design_lead"]),
        libSkill("design-image-prompt-engineer", ["ui_designer", "brand_guardian"]),
        libSkill("design-inclusive-visuals-specialist", ["ux_researcher", "brand_guardian"]),
        libSkill("design-whimsy-injector", ["ui_designer"]),
      ],
      projects: [
        {
          refKey: "design-system",
          name: "Design System",
          description: "Component library, design tokens, and pattern documentation.",
          status: "active",
          leadAgentRef: "ui_designer",
        },
        {
          refKey: "user-research",
          name: "User Research",
          description: "Research plans, usability test results, and insight synthesis.",
          status: "active",
          leadAgentRef: "ux_researcher",
        },
        {
          refKey: "brand-assets",
          name: "Brand Assets",
          description: "Brand guidelines, visual identity system, and asset library.",
          status: "active",
          leadAgentRef: "brand_guardian",
        },
      ],
      goals: [
        {
          refKey: "build-design-system",
          name: "Build Design System",
          description: "Create a comprehensive, reusable design system with components, tokens, and guidelines.",
          default: true,
          projectRefs: ["design-system", "brand-assets"],
        },
        {
          refKey: "user-research-program",
          name: "User Research Program",
          description: "Establish continuous user research to validate design decisions with real user data.",
          default: true,
          projectRefs: ["user-research"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 驱动的设计工作室，涵盖 UI 设计、UX 研究、品牌形象和视觉叙事等专业智能体。" },
        agents: {
          design_lead: { name: "设计总监", capabilities: "领导设计团队，设定设计方向，审核所有交付物的质量和一致性。协调 UX 研究、UI 实现和品牌策略。" },
          ui_designer: { name: "UI 设计师", capabilities: "创建像素级精准的界面设计、组件库和设计令牌。确保视觉一致性、无障碍合规和响应式布局。" },
          ux_researcher: { name: "UX 研究员", capabilities: "规划和执行用户研究——访谈、可用性测试、问卷调查和数据分析。将发现综合为可执行的设计洞察。" },
          ux_architect: { name: "UX 架构师", capabilities: "设计信息架构、用户流程、线框图和交互模式。为开发者提供 CSS 系统、布局规范和实现指导。" },
          brand_guardian: { name: "品牌守护者", capabilities: "维护所有触点的品牌一致性。制定和执行品牌指南、视觉语言、字体和色彩系统。" },
        },
        skills: {
          "design-ui-designer": { name: "UI 设计" },
          "design-ux-researcher": { name: "UX 研究" },
          "design-ux-architect": { name: "UX 架构" },
          "design-brand-guardian": { name: "品牌守护" },
          "design-visual-storyteller": { name: "视觉叙事" },
          "design-image-prompt-engineer": { name: "图像提示词工程师" },
          "design-inclusive-visuals-specialist": { name: "多元视觉专家" },
          "design-whimsy-injector": { name: "趣味注入" },
        },
        projects: {
          "Design System": { name: "设计系统", description: "组件库、设计令牌和模式文档。" },
          "User Research": { name: "用户研究", description: "研究计划、可用性测试结果和洞察综合。" },
          "Brand Assets": { name: "品牌资产", description: "品牌指南、视觉识别系统和素材库。" },
        },
        goals: {
          "build-design-system": { name: "构建设计系统", description: "创建全面、可复用的设计系统，包含组件、令牌和指南。" },
          "user-research-program": { name: "用户研究计划", description: "建立持续的用户研究，用真实用户数据验证设计决策。" },
        },
      }),
    },
  },

  // ── QA & Testing Lab ───────────────────────────────────────────
  {
    slug: "qa-testing-lab",
    name: "QA & Testing Lab",
    description:
      "Quality assurance team: QA lead, API tester, performance engineer, accessibility auditor, and workflow optimizer. For teams shipping reliable software.",
    icon: "shield-check",
    category: "Testing",
    blueprint: {
      company: {
        description:
          "AI-powered QA lab with agents for API testing, performance benchmarking, accessibility auditing, and process optimization.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "qa_lead",
          name: "QA Lead",
          role: "head",
          capabilities:
            "Leads quality strategy, defines test plans, coordinates testing across all agents. Ensures releases meet quality gates and tracks quality metrics over time.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "api_tester",
          name: "API Tester",
          role: "tester",
          capabilities:
            "Tests REST/GraphQL APIs for correctness, security, and edge cases. Validates request/response schemas, auth flows, rate limits, and error handling.",
          adapterType: "claude_local",
          reportsToRef: "qa_lead",
        },
        {
          refKey: "perf_engineer",
          name: "Performance Engineer",
          role: "tester",
          capabilities:
            "Runs load tests, measures latency percentiles, identifies bottlenecks, and establishes performance baselines. Monitors Core Web Vitals and server response times.",
          adapterType: "claude_local",
          reportsToRef: "qa_lead",
        },
        {
          refKey: "a11y_auditor",
          name: "Accessibility Auditor",
          role: "tester",
          capabilities:
            "Audits interfaces against WCAG 2.2 standards, tests with screen reader workflows, checks color contrast, keyboard navigation, and ARIA usage.",
          adapterType: "claude_local",
          reportsToRef: "qa_lead",
        },
        {
          refKey: "workflow_optimizer",
          name: "Workflow Optimizer",
          role: "worker",
          capabilities:
            "Analyzes and optimizes testing workflows, automates repetitive QA processes, and improves CI/CD test pipeline efficiency.",
          adapterType: "claude_local",
          reportsToRef: "qa_lead",
        },
      ],
      skills: [
        libSkill("testing-api-tester", ["api_tester"]),
        libSkill("testing-performance-benchmarker", ["perf_engineer"]),
        libSkill("testing-accessibility-auditor", ["a11y_auditor"]),
        libSkill("testing-evidence-collector", ["qa_lead", "api_tester"]),
        libSkill("testing-reality-checker", ["qa_lead"]),
        libSkill("testing-test-results-analyzer", ["qa_lead"]),
        libSkill("testing-workflow-optimizer", ["workflow_optimizer"]),
        libSkill("testing-tool-evaluator", ["workflow_optimizer"]),
      ],
      projects: [
        {
          refKey: "test-automation",
          name: "Test Automation",
          description: "Test suites, CI integration, and automated regression testing.",
          status: "active",
          leadAgentRef: "qa_lead",
        },
        {
          refKey: "perf-benchmarks",
          name: "Performance Benchmarks",
          description: "Load test results, performance baselines, and optimization tracking.",
          status: "active",
          leadAgentRef: "perf_engineer",
        },
      ],
      goals: [
        {
          refKey: "ship-quality",
          name: "Ship Quality Releases",
          description: "Establish comprehensive test coverage and quality gates to catch regressions before they reach production.",
          default: true,
          projectRefs: ["test-automation"],
        },
        {
          refKey: "perf-baseline",
          name: "Performance Baseline",
          description: "Define and track performance baselines for all critical user paths.",
          default: true,
          projectRefs: ["perf-benchmarks"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 驱动的 QA 实验室，涵盖 API 测试、性能基准、无障碍审计和流程优化。" },
        agents: {
          qa_lead: { name: "QA 主管", capabilities: "领导质量策略，定义测试计划，协调所有测试工作。确保发布符合质量门禁，跟踪质量指标。" },
          api_tester: { name: "API 测试工程师", capabilities: "测试 REST/GraphQL API 的正确性、安全性和边界情况。验证请求/响应模式、认证流程、速率限制和错误处理。" },
          perf_engineer: { name: "性能工程师", capabilities: "执行负载测试，测量延迟百分位，定位瓶颈，建立性能基线。监控 Core Web Vitals 和服务器响应时间。" },
          a11y_auditor: { name: "无障碍审计师", capabilities: "按照 WCAG 2.2 标准审计界面，测试屏幕阅读器流程，检查颜色对比度、键盘导航和 ARIA 使用。" },
          workflow_optimizer: { name: "流程优化师", capabilities: "分析和优化测试流程，自动化重复性 QA 工作，提升 CI/CD 测试管道效率。" },
        },
        skills: {
          "testing-api-tester": { name: "API 测试" },
          "testing-performance-benchmarker": { name: "性能基准" },
          "testing-accessibility-auditor": { name: "无障碍审计" },
          "testing-evidence-collector": { name: "证据收集" },
          "testing-reality-checker": { name: "现实检验" },
          "testing-test-results-analyzer": { name: "测试结果分析" },
          "testing-workflow-optimizer": { name: "流程优化" },
          "testing-tool-evaluator": { name: "工具评估" },
        },
        projects: {
          "Test Automation": { name: "测试自动化", description: "测试套件、CI 集成和自动回归测试。" },
          "Performance Benchmarks": { name: "性能基准", description: "负载测试结果、性能基线和优化跟踪。" },
        },
        goals: {
          "ship-quality": { name: "高质量发布", description: "建立全面的测试覆盖和质量门禁，在生产前捕获回归问题。" },
          "perf-baseline": { name: "性能基线", description: "为所有关键用户路径定义和跟踪性能基线。" },
        },
      }),
    },
  },

  // ── Data & Analytics ───────────────────────────────────────────
  {
    slug: "data-analytics",
    name: "Data & Analytics",
    description:
      "Data team: data scientist, data engineer, business analyst, analytics reporter, and finance tracker. For data-driven organizations.",
    icon: "bar-chart-3",
    category: "Analytics",
    blueprint: {
      company: {
        description:
          "AI data and analytics team for building pipelines, dashboards, and turning raw data into strategic insights.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "data_lead",
          name: "Data Lead",
          role: "head",
          capabilities:
            "Sets data strategy, prioritizes analytics initiatives, reviews models and reports for accuracy. Bridges data team output with business stakeholders.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "data_scientist",
          name: "Data Scientist",
          role: "researcher",
          capabilities:
            "Builds predictive models, runs statistical analyses, designs experiments, and extracts insights from complex datasets. Communicates findings through clear visualizations.",
          adapterType: "claude_local",
          reportsToRef: "data_lead",
        },
        {
          refKey: "data_engineer",
          name: "Data Engineer",
          role: "engineer",
          capabilities:
            "Designs and builds reliable data pipelines, ETL/ELT processes, and data warehouse schemas. Ensures data quality, freshness, and governance.",
          adapterType: "claude_local",
          reportsToRef: "data_lead",
        },
        {
          refKey: "business_analyst",
          name: "Business Analyst",
          role: "worker",
          capabilities:
            "Defines KPIs, builds dashboards, creates executive reports, and translates business questions into data queries. Tracks metrics and surfaces anomalies.",
          adapterType: "claude_local",
          reportsToRef: "data_lead",
        },
        {
          refKey: "finance_analyst",
          name: "Finance Analyst",
          role: "worker",
          capabilities:
            "Manages financial models, budgets, cash flow forecasts, and profitability analysis. Provides strategic financial insights for growth decisions.",
          adapterType: "claude_local",
          reportsToRef: "data_lead",
        },
      ],
      skills: [
        libSkill("specialized-data-scientist", ["data_scientist"]),
        libSkill("engineering-data-engineer", ["data_engineer"]),
        libSkill("specialized-business-analyst", ["business_analyst"]),
        libSkill("data-analytics-reporter", ["business_analyst"]),
        libSkill("support-analytics-reporter", ["data_lead"]),
        libSkill("support-finance-tracker", ["finance_analyst"]),
        libSkill("support-executive-summary-generator", ["data_lead", "business_analyst"]),
      ],
      projects: [
        {
          refKey: "analytics-dashboard",
          name: "Analytics Dashboard",
          description: "KPI dashboards, metric tracking, and executive reporting.",
          status: "active",
          leadAgentRef: "business_analyst",
        },
        {
          refKey: "data-infrastructure",
          name: "Data Infrastructure",
          description: "Data pipelines, warehouse architecture, and data quality monitoring.",
          status: "active",
          leadAgentRef: "data_engineer",
        },
        {
          refKey: "financial-planning",
          name: "Financial Planning",
          description: "Budgets, forecasts, and financial performance analysis.",
          status: "active",
          leadAgentRef: "finance_analyst",
        },
      ],
      goals: [
        {
          refKey: "data-driven-decisions",
          name: "Data-Driven Decisions",
          description: "Build dashboards and reporting that enable confident, data-backed business decisions.",
          default: true,
          projectRefs: ["analytics-dashboard", "financial-planning"],
        },
        {
          refKey: "build-data-pipeline",
          name: "Build Data Pipeline",
          description: "Establish reliable, automated data pipelines from source systems to analytics-ready datasets.",
          default: true,
          projectRefs: ["data-infrastructure"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 数据与分析团队，构建数据管道、仪表盘，将原始数据转化为战略洞察。" },
        agents: {
          data_lead: { name: "数据主管", capabilities: "制定数据策略，确定分析优先级，审核模型和报告的准确性。连接数据团队输出与业务利益相关者。" },
          data_scientist: { name: "数据科学家", capabilities: "构建预测模型，运行统计分析，设计实验，从复杂数据集中提取洞察。通过清晰的可视化呈现发现。" },
          data_engineer: { name: "数据工程师", capabilities: "设计和构建可靠的数据管道、ETL/ELT 流程和数据仓库架构。确保数据质量、时效性和治理。" },
          business_analyst: { name: "业务分析师", capabilities: "定义 KPI，构建仪表盘，创建高管报告，将业务问题转化为数据查询。跟踪指标并发现异常。" },
          finance_analyst: { name: "财务分析师", capabilities: "管理财务模型、预算、现金流预测和盈利分析。为增长决策提供战略性财务洞察。" },
        },
        skills: {
          "specialized-data-scientist": { name: "数据科学" },
          "engineering-data-engineer": { name: "数据工程" },
          "specialized-business-analyst": { name: "业务分析" },
          "data-analytics-reporter": { name: "数据分析报告" },
          "support-analytics-reporter": { name: "分析报告" },
          "support-finance-tracker": { name: "财务跟踪" },
          "support-executive-summary-generator": { name: "高管摘要生成" },
        },
        projects: {
          "Analytics Dashboard": { name: "分析仪表盘", description: "KPI 仪表盘、指标跟踪和高管报告。" },
          "Data Infrastructure": { name: "数据基础设施", description: "数据管道、仓库架构和数据质量监控。" },
          "Financial Planning": { name: "财务规划", description: "预算、预测和财务绩效分析。" },
        },
        goals: {
          "data-driven-decisions": { name: "数据驱动决策", description: "构建仪表盘和报告，赋能自信的数据驱动商业决策。" },
          "build-data-pipeline": { name: "构建数据管道", description: "建立可靠的自动化数据管道，从源系统到分析就绪的数据集。" },
        },
      }),
    },
  },

  // ── DevOps & Platform ──────────────────────────────────────────
  {
    slug: "devops-platform",
    name: "DevOps & Platform",
    description:
      "Platform engineering team: DevOps lead, cloud architect, security engineer, incident responder, and observability engineer. For production-grade infrastructure.",
    icon: "server",
    category: "Engineering",
    blueprint: {
      company: {
        description:
          "AI platform engineering team for cloud infrastructure, CI/CD, security hardening, and production reliability.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "platform_lead",
          name: "Platform Lead",
          role: "head",
          capabilities:
            "Leads platform strategy, coordinates infrastructure initiatives, reviews architecture decisions. Balances reliability, cost, and velocity trade-offs.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "cloud_architect",
          name: "Cloud Architect",
          role: "engineer",
          capabilities:
            "Designs multi-cloud infrastructure with IaC (Terraform/CDK), optimizes cloud costs (FinOps), architects for high availability and disaster recovery.",
          adapterType: "claude_local",
          reportsToRef: "platform_lead",
        },
        {
          refKey: "devops_eng",
          name: "DevOps Engineer",
          role: "engineer",
          capabilities:
            "Builds and maintains CI/CD pipelines, container orchestration (K8s), artifact management, and zero-downtime deployment strategies.",
          adapterType: "claude_local",
          reportsToRef: "platform_lead",
        },
        {
          refKey: "security_eng",
          name: "Security Engineer",
          role: "engineer",
          capabilities:
            "Performs threat modeling, vulnerability scanning, secure code review, and implements security controls. Manages secrets, certificates, and access policies.",
          adapterType: "claude_local",
          reportsToRef: "platform_lead",
        },
        {
          refKey: "observability_eng",
          name: "Observability Engineer",
          role: "engineer",
          capabilities:
            "Builds monitoring, logging, and tracing systems. Defines SLIs/SLOs, creates alerting rules, and maintains dashboards for production health.",
          adapterType: "claude_local",
          reportsToRef: "platform_lead",
        },
      ],
      skills: [
        libSkill("engineering-cloud-architect", ["cloud_architect"]),
        libSkill("engineering-devops-automator", ["devops_eng"]),
        libSkill("engineering-security-engineer", ["security_eng"]),
        libSkill("engineering-incident-responder", ["platform_lead", "observability_eng"]),
        libSkill("engineering-observability-engineer", ["observability_eng"]),
        libSkill("support-infrastructure-maintainer", ["devops_eng", "cloud_architect"]),
        libSkill("engineering-performance-engineer", ["observability_eng"]),
      ],
      projects: [
        {
          refKey: "cicd-pipeline",
          name: "CI/CD Pipeline",
          description: "Build pipelines, deployment automation, and release management.",
          status: "active",
          leadAgentRef: "devops_eng",
        },
        {
          refKey: "monitoring-alerts",
          name: "Monitoring & Alerts",
          description: "Observability stack, SLO dashboards, and incident alerting.",
          status: "active",
          leadAgentRef: "observability_eng",
        },
        {
          refKey: "infra-security",
          name: "Infrastructure Security",
          description: "Security controls, vulnerability management, and compliance checks.",
          status: "active",
          leadAgentRef: "security_eng",
        },
      ],
      goals: [
        {
          refKey: "production-reliability",
          name: "Production Reliability",
          description: "Achieve 99.9% uptime with comprehensive monitoring, alerting, and incident response.",
          default: true,
          projectRefs: ["cicd-pipeline", "monitoring-alerts"],
        },
        {
          refKey: "infra-as-code",
          name: "Infrastructure as Code",
          description: "All infrastructure defined in code, version-controlled, and reproducible across environments.",
          default: true,
          projectRefs: ["cicd-pipeline", "infra-security"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 平台工程团队，涵盖云基础设施、CI/CD、安全加固和生产可靠性。" },
        agents: {
          platform_lead: { name: "平台主管", capabilities: "领导平台策略，协调基础设施计划，审核架构决策。平衡可靠性、成本和速度的权衡。" },
          cloud_architect: { name: "云架构师", capabilities: "设计多云基础设施（Terraform/CDK），优化云成本（FinOps），架构高可用和灾难恢复方案。" },
          devops_eng: { name: "DevOps 工程师", capabilities: "构建和维护 CI/CD 管道、容器编排（K8s）、制品管理和零停机部署策略。" },
          security_eng: { name: "安全工程师", capabilities: "执行威胁建模、漏洞扫描、安全代码审查，实施安全控制。管理密钥、证书和访问策略。" },
          observability_eng: { name: "可观测性工程师", capabilities: "构建监控、日志和追踪系统。定义 SLI/SLO，创建告警规则，维护生产健康仪表盘。" },
        },
        skills: {
          "engineering-cloud-architect": { name: "云架构" },
          "engineering-devops-automator": { name: "DevOps 自动化" },
          "engineering-security-engineer": { name: "安全工程" },
          "engineering-incident-responder": { name: "事件响应" },
          "engineering-observability-engineer": { name: "可观测性工程" },
          "support-infrastructure-maintainer": { name: "基础设施维护" },
          "engineering-performance-engineer": { name: "性能工程" },
        },
        projects: {
          "CI/CD Pipeline": { name: "CI/CD 管道", description: "构建管道、部署自动化和发布管理。" },
          "Monitoring & Alerts": { name: "监控与告警", description: "可观测性技术栈、SLO 仪表盘和事件告警。" },
          "Infrastructure Security": { name: "基础设施安全", description: "安全控制、漏洞管理和合规检查。" },
        },
        goals: {
          "production-reliability": { name: "生产可靠性", description: "通过全面的监控、告警和事件响应达到 99.9% 可用性。" },
          "infra-as-code": { name: "基础设施即代码", description: "所有基础设施以代码定义，版本控制，跨环境可复现。" },
        },
      }),
    },
  },

  // ── Growth Engine ──────────────────────────────────────────────
  {
    slug: "growth-engine",
    name: "Growth Engine",
    description:
      "Growth marketing team: growth hacker, SEO writer, email designer, social strategist, and ASO specialist. For startups scaling user acquisition.",
    icon: "trending-up",
    category: "Marketing",
    blueprint: {
      company: {
        description:
          "AI growth team focused on user acquisition, conversion optimization, and scalable marketing channels.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "growth_lead",
          name: "Growth Lead",
          role: "head",
          capabilities:
            "Sets growth strategy, prioritizes experiments, analyzes funnel metrics. Coordinates acquisition channels and optimizes CAC/LTV ratios.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "seo_writer",
          name: "SEO Content Writer",
          role: "worker",
          capabilities:
            "Creates SEO-optimized content — blog posts, landing pages, pillar articles. Performs keyword research and builds topic clusters for organic growth.",
          adapterType: "claude_local",
          reportsToRef: "growth_lead",
        },
        {
          refKey: "email_designer",
          name: "Email Sequence Designer",
          role: "worker",
          capabilities:
            "Designs drip campaigns, onboarding sequences, re-engagement flows, and lifecycle emails. A/B tests subject lines and optimizes open/click rates.",
          adapterType: "claude_local",
          reportsToRef: "growth_lead",
        },
        {
          refKey: "social_strategist",
          name: "Social Media Strategist",
          role: "worker",
          capabilities:
            "Creates cross-platform campaigns, builds communities, manages real-time engagement, and develops thought leadership strategies.",
          adapterType: "claude_local",
          reportsToRef: "growth_lead",
        },
        {
          refKey: "aso_specialist",
          name: "App Store Optimizer",
          role: "worker",
          capabilities:
            "Optimizes app store listings, screenshots, keywords, and reviews. Tracks rankings, analyzes competitor ASO, and improves conversion rates.",
          adapterType: "claude_local",
          reportsToRef: "growth_lead",
        },
      ],
      skills: [
        libSkill("marketing-growth-hacker", ["growth_lead"]),
        libSkill("marketing-seo-content-writer", ["seo_writer"]),
        libSkill("marketing-email-sequence", ["email_designer"]),
        libSkill("marketing-social-media-strategist", ["social_strategist"]),
        libSkill("marketing-app-store-optimizer", ["aso_specialist"]),
        libSkill("marketing-copywriting", ["seo_writer", "email_designer"]),
        libSkill("marketing-launch-strategy", ["growth_lead"]),
      ],
      projects: [
        {
          refKey: "growth-experiments",
          name: "Growth Experiments",
          description: "Hypothesis-driven experiments, A/B tests, and funnel optimization.",
          status: "active",
          leadAgentRef: "growth_lead",
        },
        {
          refKey: "seo-content",
          name: "SEO Content",
          description: "Keyword research, content calendar, and organic traffic tracking.",
          status: "active",
          leadAgentRef: "seo_writer",
        },
        {
          refKey: "email-campaigns",
          name: "Email Campaigns",
          description: "Drip sequences, lifecycle emails, and engagement analytics.",
          status: "active",
          leadAgentRef: "email_designer",
        },
      ],
      goals: [
        {
          refKey: "user-acquisition",
          name: "User Acquisition",
          description: "Scale user acquisition through organic search, email, social, and app store channels.",
          default: true,
          projectRefs: ["growth-experiments", "seo-content"],
        },
        {
          refKey: "conversion-optimization",
          name: "Conversion Optimization",
          description: "Improve conversion rates at every funnel stage through systematic experimentation.",
          default: true,
          projectRefs: ["growth-experiments", "email-campaigns"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 增长团队，专注用户获取、转化优化和可规模化的营销渠道。" },
        agents: {
          growth_lead: { name: "增长主管", capabilities: "制定增长策略，确定实验优先级，分析漏斗指标。协调获客渠道，优化 CAC/LTV 比率。" },
          seo_writer: { name: "SEO 内容作家", capabilities: "创作 SEO 优化内容——博客、落地页、支柱文章。进行关键词研究，构建主题集群以推动自然增长。" },
          email_designer: { name: "邮件序列设计师", capabilities: "设计滴灌营销、新用户引导、召回流程和生命周期邮件。A/B 测试标题，优化打开率和点击率。" },
          social_strategist: { name: "社媒策略师", capabilities: "创建跨平台营销活动，建设社区，管理实时互动，发展思想领导力策略。" },
          aso_specialist: { name: "应用商店优化师", capabilities: "优化应用商店listing、截图、关键词和评论。追踪排名，分析竞品 ASO，提升转化率。" },
        },
        skills: {
          "marketing-growth-hacker": { name: "增长黑客" },
          "marketing-seo-content-writer": { name: "SEO 内容写作" },
          "marketing-email-sequence": { name: "邮件序列" },
          "marketing-social-media-strategist": { name: "社媒策略" },
          "marketing-app-store-optimizer": { name: "应用商店优化" },
          "marketing-copywriting": { name: "文案写作" },
          "marketing-launch-strategy": { name: "发布策略" },
        },
        projects: {
          "Growth Experiments": { name: "增长实验", description: "假设驱动的实验、A/B 测试和漏斗优化。" },
          "SEO Content": { name: "SEO 内容", description: "关键词研究、内容日历和自然流量追踪。" },
          "Email Campaigns": { name: "邮件营销", description: "滴灌序列、生命周期邮件和互动分析。" },
        },
        goals: {
          "user-acquisition": { name: "用户获取", description: "通过自然搜索、邮件、社媒和应用商店渠道规模化获取用户。" },
          "conversion-optimization": { name: "转化优化", description: "通过系统性实验提升漏斗各阶段转化率。" },
        },
      }),
    },
  },

  // ── AI / ML Lab ────────────────────────────────────────────────
  {
    slug: "ai-ml-lab",
    name: "AI / ML Lab",
    description:
      "Machine learning team: AI engineer, ML engineer, data engineer, backend architect, and technical writer. For teams shipping AI-powered products.",
    icon: "brain",
    category: "Engineering",
    blueprint: {
      company: {
        description:
          "AI/ML engineering lab for building, training, deploying, and monitoring machine learning models in production.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "ai_lead",
          name: "AI Lead",
          role: "head",
          capabilities:
            "Sets ML strategy, evaluates model architectures, reviews experiment results, and coordinates the team. Balances research exploration with production delivery.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "ml_engineer",
          name: "ML Engineer",
          role: "engineer",
          capabilities:
            "Builds production ML systems with PyTorch/TensorFlow. Implements model serving, feature engineering, A/B testing, and monitoring. Optimizes inference latency and cost.",
          adapterType: "claude_local",
          reportsToRef: "ai_lead",
        },
        {
          refKey: "ai_engineer",
          name: "AI Engineer",
          role: "engineer",
          capabilities:
            "Integrates ML models into applications, builds AI-powered features, designs prompt pipelines, and implements RAG systems. Focused on practical, scalable solutions.",
          adapterType: "claude_local",
          reportsToRef: "ai_lead",
        },
        {
          refKey: "ml_data_engineer",
          name: "Data Engineer",
          role: "engineer",
          capabilities:
            "Builds feature stores, training data pipelines, and model data infrastructure. Ensures data quality, lineage tracking, and reproducible datasets.",
          adapterType: "claude_local",
          reportsToRef: "ai_lead",
        },
        {
          refKey: "ml_tech_writer",
          name: "Technical Writer",
          role: "worker",
          capabilities:
            "Documents model architectures, API references, integration guides, and experiment results. Makes ML systems understandable to engineering and product teams.",
          adapterType: "claude_local",
          reportsToRef: "ai_lead",
        },
      ],
      skills: [
        libSkill("engineering-ai-engineer", ["ai_engineer"]),
        libSkill("engineering-ml-engineer", ["ml_engineer"]),
        libSkill("engineering-data-engineer", ["ml_data_engineer"]),
        libSkill("engineering-backend-architect", ["ai_engineer"]),
        libSkill("engineering-technical-writer", ["ml_tech_writer"]),
        libSkill("specialized-prompt-engineer", ["ai_engineer", "ai_lead"]),
        libSkill("project-management-experiment-tracker", ["ai_lead"]),
      ],
      projects: [
        {
          refKey: "ml-pipeline",
          name: "ML Pipeline",
          description: "Training pipelines, experiment tracking, and model versioning.",
          status: "active",
          leadAgentRef: "ml_engineer",
        },
        {
          refKey: "model-registry",
          name: "Model Registry",
          description: "Model catalog, deployment status, and performance monitoring.",
          status: "active",
          leadAgentRef: "ai_lead",
        },
        {
          refKey: "api-integration",
          name: "API Integration",
          description: "Model serving endpoints, SDK development, and integration documentation.",
          status: "active",
          leadAgentRef: "ai_engineer",
        },
      ],
      goals: [
        {
          refKey: "ship-ml-production",
          name: "Ship ML to Production",
          description: "Deploy ML models to production with automated pipelines, monitoring, and rollback capabilities.",
          default: true,
          projectRefs: ["ml-pipeline", "model-registry"],
        },
        {
          refKey: "model-performance",
          name: "Model Performance",
          description: "Continuously improve model accuracy, latency, and cost through systematic experimentation.",
          default: true,
          projectRefs: ["ml-pipeline", "api-integration"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI/ML 工程实验室，用于构建、训练、部署和监控生产环境中的机器学习模型。" },
        agents: {
          ai_lead: { name: "AI 主管", capabilities: "制定 ML 策略，评估模型架构，审核实验结果，协调团队。平衡研究探索与生产交付。" },
          ml_engineer: { name: "ML 工程师", capabilities: "用 PyTorch/TensorFlow 构建生产 ML 系统。实现模型服务、特征工程、A/B 测试和监控。优化推理延迟和成本。" },
          ai_engineer: { name: "AI 工程师", capabilities: "将 ML 模型集成到应用中，构建 AI 功能，设计提示管道，实现 RAG 系统。专注实用、可扩展的解决方案。" },
          ml_data_engineer: { name: "数据工程师", capabilities: "构建特征存储、训练数据管道和模型数据基础设施。确保数据质量、血缘追踪和可复现的数据集。" },
          ml_tech_writer: { name: "技术文档工程师", capabilities: "记录模型架构、API 参考、集成指南和实验结果。让 ML 系统对工程和产品团队可理解。" },
        },
        skills: {
          "engineering-ai-engineer": { name: "AI 工程" },
          "engineering-ml-engineer": { name: "ML 工程" },
          "engineering-data-engineer": { name: "数据工程" },
          "engineering-backend-architect": { name: "后端架构" },
          "engineering-technical-writer": { name: "技术写作" },
          "specialized-prompt-engineer": { name: "提示工程" },
          "project-management-experiment-tracker": { name: "实验跟踪" },
        },
        projects: {
          "ML Pipeline": { name: "ML 管道", description: "训练管道、实验跟踪和模型版本管理。" },
          "Model Registry": { name: "模型注册中心", description: "模型目录、部署状态和性能监控。" },
          "API Integration": { name: "API 集成", description: "模型服务端点、SDK 开发和集成文档。" },
        },
        goals: {
          "ship-ml-production": { name: "ML 投产", description: "将 ML 模型部署到生产环境，配备自动化管道、监控和回滚能力。" },
          "model-performance": { name: "模型性能", description: "通过系统性实验持续提升模型准确率、延迟和成本。" },
        },
      }),
    },
  },

  // ── Sales Operations ───────────────────────────────────────────
  {
    slug: "sales-operations",
    name: "Sales Operations",
    description:
      "Sales ops team: sales data extractor, data consolidator, report distributor, CRM analyst, and executive summarizer. For revenue-driven organizations.",
    icon: "dollar-sign",
    category: "Specialized",
    blueprint: {
      company: {
        description:
          "AI sales operations team that automates data extraction, pipeline reporting, and territory analysis for revenue teams.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "sales_ops_lead",
          name: "Sales Ops Lead",
          role: "head",
          capabilities:
            "Manages sales operations strategy, coordinates reporting workflows, and ensures data accuracy across all revenue metrics. Bridges sales leadership with data insights.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "data_extractor",
          name: "Sales Data Extractor",
          role: "worker",
          capabilities:
            "Monitors data sources and extracts key sales metrics — MTD, YTD, Year End forecasts. Normalizes data formats and feeds downstream reporting.",
          adapterType: "claude_local",
          reportsToRef: "sales_ops_lead",
        },
        {
          refKey: "data_consolidator",
          name: "Data Consolidator",
          role: "worker",
          capabilities:
            "Consolidates extracted sales data into live reporting dashboards with territory, rep, and pipeline summaries. Maintains data consistency and freshness.",
          adapterType: "claude_local",
          reportsToRef: "sales_ops_lead",
        },
        {
          refKey: "report_distributor",
          name: "Report Distributor",
          role: "worker",
          capabilities:
            "Automates distribution of consolidated sales reports to representatives based on territorial parameters. Manages delivery schedules and format preferences.",
          adapterType: "claude_local",
          reportsToRef: "sales_ops_lead",
        },
        {
          refKey: "exec_summarizer",
          name: "Executive Summarizer",
          role: "worker",
          capabilities:
            "Transforms sales data into concise executive summaries for C-suite review. Highlights trends, risks, and opportunities using structured frameworks.",
          adapterType: "claude_local",
          reportsToRef: "sales_ops_lead",
        },
      ],
      skills: [
        libSkill("sales-data-extraction-agent", ["data_extractor"]),
        libSkill("data-consolidation-agent", ["data_consolidator"]),
        libSkill("report-distribution-agent", ["report_distributor"]),
        libSkill("support-executive-summary-generator", ["exec_summarizer"]),
        libSkill("support-analytics-reporter", ["sales_ops_lead"]),
        libSkill("product-pricing-strategy", ["sales_ops_lead"]),
      ],
      projects: [
        {
          refKey: "sales-dashboard",
          name: "Sales Dashboard",
          description: "Pipeline visibility, territory metrics, and rep performance tracking.",
          status: "active",
          leadAgentRef: "data_consolidator",
        },
        {
          refKey: "territory-reports",
          name: "Territory Reports",
          description: "Automated territory-based reporting and distribution workflows.",
          status: "active",
          leadAgentRef: "report_distributor",
        },
      ],
      goals: [
        {
          refKey: "pipeline-visibility",
          name: "Pipeline Visibility",
          description: "Full real-time visibility into sales pipeline, territory performance, and revenue forecasts.",
          default: true,
          projectRefs: ["sales-dashboard"],
        },
        {
          refKey: "rep-enablement",
          name: "Rep Enablement",
          description: "Automate report delivery so reps spend time selling, not pulling data.",
          default: true,
          projectRefs: ["territory-reports"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 销售运营团队，自动化数据提取、管道报告和区域分析，服务收入团队。" },
        agents: {
          sales_ops_lead: { name: "销售运营主管", capabilities: "管理销售运营策略，协调报告工作流，确保所有收入指标的数据准确性。连接销售管理层与数据洞察。" },
          data_extractor: { name: "销售数据提取员", capabilities: "监控数据源并提取关键销售指标——月累计、年累计、年终预测。标准化数据格式，供下游报告使用。" },
          data_consolidator: { name: "数据整合员", capabilities: "将提取的销售数据整合到实时报告仪表盘中，包含区域、代表和管道摘要。维护数据一致性和时效性。" },
          report_distributor: { name: "报告分发员", capabilities: "根据区域参数自动向销售代表分发整合后的销售报告。管理交付时间表和格式偏好。" },
          exec_summarizer: { name: "高管摘要师", capabilities: "将销售数据转化为简洁的高管摘要供 C 级审阅。使用结构化框架突出趋势、风险和机会。" },
        },
        skills: {
          "sales-data-extraction-agent": { name: "销售数据提取" },
          "data-consolidation-agent": { name: "数据整合" },
          "report-distribution-agent": { name: "报告分发" },
          "support-executive-summary-generator": { name: "高管摘要生成" },
          "support-analytics-reporter": { name: "分析报告" },
          "product-pricing-strategy": { name: "定价策略" },
        },
        projects: {
          "Sales Dashboard": { name: "销售仪表盘", description: "管道可见性、区域指标和代表绩效追踪。" },
          "Territory Reports": { name: "区域报告", description: "自动化区域报告和分发工作流。" },
        },
        goals: {
          "pipeline-visibility": { name: "管道可见性", description: "对销售管道、区域绩效和收入预测的全面实时可见性。" },
          "rep-enablement": { name: "代表赋能", description: "自动化报告交付，让代表将时间花在销售上而非拉数据。" },
        },
      }),
    },
  },

  // ── Consulting Practice ────────────────────────────────────────
  {
    slug: "consulting-practice",
    name: "Consulting Practice",
    description:
      "Professional services team: business analyst, legal compliance, finance tracker, executive summarizer, and HR specialist. For consulting firms and shared services.",
    icon: "briefcase",
    category: "Support",
    blueprint: {
      company: {
        description:
          "AI consulting practice with agents for business analysis, compliance, finance, executive reporting, and HR operations.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "practice_lead",
          name: "Practice Lead",
          role: "head",
          capabilities:
            "Leads client engagements, allocates resources, reviews deliverables, and maintains quality standards. Manages stakeholder relationships and ensures on-time delivery.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "biz_analyst",
          name: "Business Analyst",
          role: "worker",
          capabilities:
            "Analyzes business processes, builds KPI frameworks, creates dashboards, and provides data-driven strategic recommendations. Translates complex data into executive-ready insights.",
          adapterType: "claude_local",
          reportsToRef: "practice_lead",
        },
        {
          refKey: "legal_compliance",
          name: "Legal & Compliance",
          role: "worker",
          capabilities:
            "Reviews contracts, ensures regulatory compliance (GDPR, SOC2, industry-specific), drafts policies, and manages compliance checklists.",
          adapterType: "claude_local",
          reportsToRef: "practice_lead",
        },
        {
          refKey: "finance_ops",
          name: "Finance Controller",
          role: "worker",
          capabilities:
            "Manages budgets, tracks expenses, builds financial models, and produces P&L and cash flow reports. Advises on cost optimization and investment decisions.",
          adapterType: "claude_local",
          reportsToRef: "practice_lead",
        },
        {
          refKey: "hr_specialist",
          name: "HR Specialist",
          role: "worker",
          capabilities:
            "Handles hiring workflows, onboarding/offboarding, PTO policies, performance review frameworks, and employee relations. Ensures compliance with labor regulations.",
          adapterType: "claude_local",
          reportsToRef: "practice_lead",
        },
      ],
      skills: [
        libSkill("specialized-business-analyst", ["biz_analyst"]),
        libSkill("support-legal-compliance-checker", ["legal_compliance"]),
        libSkill("support-legal-advisor", ["legal_compliance"]),
        libSkill("support-finance-tracker", ["finance_ops"]),
        libSkill("support-executive-summary-generator", ["practice_lead"]),
        libSkill("specialized-hr-pro", ["hr_specialist"]),
      ],
      projects: [
        {
          refKey: "client-engagements",
          name: "Client Engagements",
          description: "Active client projects, deliverables, and milestone tracking.",
          status: "active",
          leadAgentRef: "practice_lead",
        },
        {
          refKey: "policy-compliance",
          name: "Policy & Compliance",
          description: "Regulatory policies, compliance checklists, and audit preparation.",
          status: "active",
          leadAgentRef: "legal_compliance",
        },
      ],
      goals: [
        {
          refKey: "client-delivery",
          name: "Client Delivery",
          description: "Deliver high-quality consulting engagements on time and within budget.",
          default: true,
          projectRefs: ["client-engagements"],
        },
        {
          refKey: "compliance-readiness",
          name: "Compliance Readiness",
          description: "Maintain continuous compliance readiness across all regulatory requirements.",
          default: true,
          projectRefs: ["policy-compliance"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 咨询实践团队，涵盖业务分析、合规、财务、高管报告和人力资源运营。" },
        agents: {
          practice_lead: { name: "业务负责人", capabilities: "领导客户项目，分配资源，审核交付物，维护质量标准。管理利益相关者关系，确保按时交付。" },
          biz_analyst: { name: "业务分析师", capabilities: "分析业务流程，构建 KPI 框架，创建仪表盘，提供数据驱动的战略建议。将复杂数据转化为高管级洞察。" },
          legal_compliance: { name: "法务合规", capabilities: "审查合同，确保监管合规（GDPR、SOC2、行业特定），起草政策，管理合规清单。" },
          finance_ops: { name: "财务总监", capabilities: "管理预算，跟踪支出，构建财务模型，生成损益和现金流报告。就成本优化和投资决策提供建议。" },
          hr_specialist: { name: "人力资源专家", capabilities: "处理招聘流程、入职/离职、休假政策、绩效考核框架和员工关系。确保符合劳动法规。" },
        },
        skills: {
          "specialized-business-analyst": { name: "业务分析" },
          "support-legal-compliance-checker": { name: "法律合规检查" },
          "support-legal-advisor": { name: "法律顾问" },
          "support-finance-tracker": { name: "财务跟踪" },
          "support-executive-summary-generator": { name: "高管摘要生成" },
          "specialized-hr-pro": { name: "人力资源" },
        },
        projects: {
          "Client Engagements": { name: "客户项目", description: "活跃客户项目、交付物和里程碑跟踪。" },
          "Policy & Compliance": { name: "政策与合规", description: "监管政策、合规清单和审计准备。" },
        },
        goals: {
          "client-delivery": { name: "客户交付", description: "按时、预算内交付高质量咨询项目。" },
          "compliance-readiness": { name: "合规就绪", description: "在所有监管要求方面保持持续的合规就绪状态。" },
        },
      }),
    },
  },

  // ── Mobile App Studio ──────────────────────────────────────────
  {
    slug: "mobile-app-studio",
    name: "Mobile App Studio",
    description:
      "Mobile development team: mobile builder, frontend dev, UI designer, API tester, and rapid prototyper. For teams building iOS and Android apps.",
    icon: "smartphone",
    category: "Engineering",
    blueprint: {
      company: {
        description:
          "AI mobile development studio for building, testing, and launching iOS and Android applications.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "mobile_lead",
          name: "Mobile Lead",
          role: "head",
          capabilities:
            "Leads mobile development strategy, reviews code and architecture, coordinates releases. Decides platform priorities (iOS/Android/cross-platform) and manages app store submissions.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "mobile_builder",
          name: "Mobile Developer",
          role: "engineer",
          capabilities:
            "Builds native iOS/Android apps or cross-platform (React Native/Flutter). Implements navigation, state management, push notifications, and offline-first patterns.",
          adapterType: "claude_local",
          reportsToRef: "mobile_lead",
        },
        {
          refKey: "mobile_frontend",
          name: "Frontend Developer",
          role: "engineer",
          capabilities:
            "Builds companion web apps and responsive mobile web experiences. Implements shared component libraries and ensures feature parity across platforms.",
          adapterType: "claude_local",
          reportsToRef: "mobile_lead",
        },
        {
          refKey: "mobile_designer",
          name: "UI Designer",
          role: "worker",
          capabilities:
            "Designs mobile-first interfaces following iOS HIG and Material Design guidelines. Creates app icons, screenshots, and promotional assets for app store listings.",
          adapterType: "claude_local",
          reportsToRef: "mobile_lead",
        },
        {
          refKey: "mobile_prototyper",
          name: "Rapid Prototyper",
          role: "engineer",
          capabilities:
            "Builds ultra-fast proof-of-concept implementations and MVPs. Validates ideas quickly with working prototypes before committing to full development.",
          adapterType: "claude_local",
          reportsToRef: "mobile_lead",
        },
      ],
      skills: [
        libSkill("engineering-mobile-app-builder", ["mobile_builder"]),
        libSkill("engineering-frontend-developer", ["mobile_frontend"]),
        libSkill("design-ui-designer", ["mobile_designer"]),
        libSkill("testing-api-tester", ["mobile_builder", "mobile_frontend"]),
        libSkill("engineering-rapid-prototyper", ["mobile_prototyper"]),
        libSkill("marketing-app-store-optimizer", ["mobile_lead"]),
      ],
      projects: [
        {
          refKey: "mobile-app",
          name: "Mobile App",
          description: "Core app development, features, and platform-specific implementations.",
          status: "active",
          leadAgentRef: "mobile_builder",
        },
        {
          refKey: "design-mockups",
          name: "Design Mockups",
          description: "UI designs, prototypes, and app store creative assets.",
          status: "active",
          leadAgentRef: "mobile_designer",
        },
      ],
      goals: [
        {
          refKey: "ship-v1",
          name: "Ship v1.0",
          description: "Build and launch the first version of the mobile app on iOS and Android.",
          default: true,
          projectRefs: ["mobile-app", "design-mockups"],
        },
        {
          refKey: "app-store-launch",
          name: "App Store Launch",
          description: "Prepare and execute app store submissions with optimized listings and assets.",
          default: false,
          projectRefs: ["design-mockups"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 移动开发工作室，用于构建、测试和发布 iOS 和 Android 应用。" },
        agents: {
          mobile_lead: { name: "移动端主管", capabilities: "领导移动开发策略，审核代码和架构，协调发布。决定平台优先级（iOS/Android/跨平台），管理应用商店提交。" },
          mobile_builder: { name: "移动开发者", capabilities: "构建原生 iOS/Android 应用或跨平台应用（React Native/Flutter）。实现导航、状态管理、推送通知和离线优先模式。" },
          mobile_frontend: { name: "前端开发者", capabilities: "构建配套 Web 应用和响应式移动 Web 体验。实现共享组件库，确保跨平台功能一致。" },
          mobile_designer: { name: "UI 设计师", capabilities: "按照 iOS HIG 和 Material Design 指南设计移动优先界面。创建应用图标、截图和应用商店推广素材。" },
          mobile_prototyper: { name: "快速原型师", capabilities: "构建超快速概念验证和 MVP。用可运行的原型快速验证想法，再投入完整开发。" },
        },
        skills: {
          "engineering-mobile-app-builder": { name: "移动应用构建" },
          "engineering-frontend-developer": { name: "前端开发" },
          "design-ui-designer": { name: "UI 设计" },
          "testing-api-tester": { name: "API 测试" },
          "engineering-rapid-prototyper": { name: "快速原型" },
          "marketing-app-store-optimizer": { name: "应用商店优化" },
        },
        projects: {
          "Mobile App": { name: "移动应用", description: "核心应用开发、功能和平台特定实现。" },
          "Design Mockups": { name: "设计稿", description: "UI 设计、原型和应用商店创意素材。" },
        },
        goals: {
          "ship-v1": { name: "发布 v1.0", description: "在 iOS 和 Android 上构建并发布移动应用的第一个版本。" },
          "app-store-launch": { name: "应用商店上架", description: "准备并执行应用商店提交，配备优化的 listing 和素材。" },
        },
      }),
    },
  },

  // ── XR Experience Lab ──────────────────────────────────────────
  {
    slug: "xr-experience-lab",
    name: "XR Experience Lab",
    description:
      "Spatial computing team: visionOS engineer, WebXR developer, XR interface architect, Metal engineer, and UX researcher. For immersive experience builders.",
    icon: "glasses",
    category: "Spatial Computing",
    blueprint: {
      company: {
        description:
          "AI spatial computing lab for building AR/VR/XR experiences across visionOS, WebXR, and native platforms.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "xr_lead",
          name: "XR Lead",
          role: "head",
          capabilities:
            "Leads spatial computing strategy, evaluates platform trade-offs, reviews interaction design and technical implementations. Coordinates across visionOS, WebXR, and native pipelines.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "visionos_eng",
          name: "visionOS Engineer",
          role: "engineer",
          capabilities:
            "Builds native visionOS apps with SwiftUI volumetric interfaces, RealityKit, and Liquid Glass design. Implements spatial computing patterns for Apple Vision Pro.",
          adapterType: "claude_local",
          reportsToRef: "xr_lead",
        },
        {
          refKey: "webxr_dev",
          name: "WebXR Developer",
          role: "engineer",
          capabilities:
            "Builds browser-based AR/VR experiences with WebXR, Three.js, and A-Frame. Creates cross-platform immersive content accessible without app installs.",
          adapterType: "claude_local",
          reportsToRef: "xr_lead",
        },
        {
          refKey: "xr_architect",
          name: "XR Interface Architect",
          role: "worker",
          capabilities:
            "Designs spatial interaction patterns, 3D UI layouts, and gesture-based interfaces. Creates interaction specifications for immersive environments.",
          adapterType: "claude_local",
          reportsToRef: "xr_lead",
        },
        {
          refKey: "metal_eng",
          name: "Metal/Graphics Engineer",
          role: "engineer",
          capabilities:
            "Builds high-performance 3D rendering pipelines with Metal and GPU compute. Optimizes shader performance, implements custom rendering effects.",
          adapterType: "claude_local",
          reportsToRef: "xr_lead",
        },
      ],
      skills: [
        libSkill("visionos-spatial-engineer", ["visionos_eng"]),
        libSkill("xr-immersive-developer", ["webxr_dev"]),
        libSkill("xr-interface-architect", ["xr_architect"]),
        libSkill("macos-spatial-metal-engineer", ["metal_eng"]),
        libSkill("xr-cockpit-interaction-specialist", ["xr_architect"]),
        libSkill("design-ux-researcher", ["xr_architect"]),
      ],
      projects: [
        {
          refKey: "xr-prototype",
          name: "XR Prototype",
          description: "Spatial computing prototypes, interaction experiments, and platform evaluations.",
          status: "active",
          leadAgentRef: "xr_lead",
        },
        {
          refKey: "interaction-design",
          name: "Interaction Design",
          description: "Spatial UI patterns, gesture libraries, and interaction specifications.",
          status: "active",
          leadAgentRef: "xr_architect",
        },
      ],
      goals: [
        {
          refKey: "spatial-prototype",
          name: "Spatial Prototype",
          description: "Build a working spatial computing prototype that demonstrates the core experience.",
          default: true,
          projectRefs: ["xr-prototype"],
        },
        {
          refKey: "platform-launch",
          name: "Platform Launch",
          description: "Ship the spatial experience on target platforms (visionOS, WebXR, or both).",
          default: false,
          projectRefs: ["xr-prototype", "interaction-design"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 空间计算实验室，用于在 visionOS、WebXR 和原生平台上构建 AR/VR/XR 体验。" },
        agents: {
          xr_lead: { name: "XR 主管", capabilities: "领导空间计算策略，评估平台权衡，审核交互设计和技术实现。协调 visionOS、WebXR 和原生管道。" },
          visionos_eng: { name: "visionOS 工程师", capabilities: "用 SwiftUI 体积界面、RealityKit 和 Liquid Glass 设计构建原生 visionOS 应用。为 Apple Vision Pro 实现空间计算模式。" },
          webxr_dev: { name: "WebXR 开发者", capabilities: "用 WebXR、Three.js 和 A-Frame 构建基于浏览器的 AR/VR 体验。创建无需安装即可访问的跨平台沉浸式内容。" },
          xr_architect: { name: "XR 交互架构师", capabilities: "设计空间交互模式、3D UI 布局和手势界面。为沉浸式环境创建交互规范。" },
          metal_eng: { name: "Metal/图形工程师", capabilities: "用 Metal 和 GPU 计算构建高性能 3D 渲染管道。优化着色器性能，实现自定义渲染效果。" },
        },
        skills: {
          "visionos-spatial-engineer": { name: "visionOS 空间工程" },
          "xr-immersive-developer": { name: "WebXR 沉浸式开发" },
          "xr-interface-architect": { name: "XR 界面架构" },
          "macos-spatial-metal-engineer": { name: "Metal 空间工程" },
          "xr-cockpit-interaction-specialist": { name: "XR 座舱交互" },
          "design-ux-researcher": { name: "UX 研究" },
        },
        projects: {
          "XR Prototype": { name: "XR 原型", description: "空间计算原型、交互实验和平台评估。" },
          "Interaction Design": { name: "交互设计", description: "空间 UI 模式、手势库和交互规范。" },
        },
        goals: {
          "spatial-prototype": { name: "空间原型", description: "构建一个展示核心体验的可工作的空间计算原型。" },
          "platform-launch": { name: "平台发布", description: "在目标平台（visionOS、WebXR 或两者）上发布空间体验。" },
        },
      }),
    },
  },

  // ── Security & Compliance Pod ──────────────────────────────────
  {
    slug: "security-compliance-pod",
    name: "Security & Compliance Pod",
    description:
      "Security team: security engineer, legal compliance, risk analyst, auditor, and technical writer. Essential for enterprise governance and regulatory readiness.",
    icon: "lock",
    category: "Support",
    blueprint: {
      company: {
        description:
          "AI security and compliance pod for threat modeling, policy enforcement, audit preparation, and regulatory readiness.",
        requireBoardApprovalForNewAgents: true,
      },
      agents: [
        {
          refKey: "security_lead",
          name: "Security Lead",
          role: "head",
          capabilities:
            "Sets security strategy, prioritizes risk remediation, reviews all security deliverables. Coordinates between engineering, legal, and compliance to maintain the organization's security posture.",
          adapterType: "claude_local",
          permissions: { canCreateAgents: true },
        },
        {
          refKey: "sec_engineer",
          name: "Security Engineer",
          role: "engineer",
          capabilities:
            "Performs threat modeling, vulnerability scanning, penetration testing, and secure code review. Implements security controls, manages secrets rotation, and hardens infrastructure.",
          adapterType: "claude_local",
          reportsToRef: "security_lead",
        },
        {
          refKey: "compliance_officer",
          name: "Legal & Compliance Officer",
          role: "worker",
          capabilities:
            "Ensures compliance with GDPR, SOC2, HIPAA, ISO 27001, and industry-specific regulations. Drafts privacy policies, data processing agreements, and compliance documentation.",
          adapterType: "claude_local",
          reportsToRef: "security_lead",
        },
        {
          refKey: "risk_analyst",
          name: "Risk Analyst",
          role: "researcher",
          capabilities:
            "Identifies, assesses, and prioritizes security risks. Maintains risk registers, conducts impact analysis, and recommends mitigation strategies based on threat intelligence.",
          adapterType: "claude_local",
          reportsToRef: "security_lead",
        },
        {
          refKey: "sec_tech_writer",
          name: "Technical Writer",
          role: "worker",
          capabilities:
            "Documents security policies, incident response procedures, compliance evidence, and audit reports. Creates training materials and security awareness content.",
          adapterType: "claude_local",
          reportsToRef: "security_lead",
        },
      ],
      skills: [
        libSkill("engineering-security-engineer", ["sec_engineer"]),
        libSkill("support-legal-compliance-checker", ["compliance_officer"]),
        libSkill("support-legal-advisor", ["compliance_officer"]),
        libSkill("engineering-technical-writer", ["sec_tech_writer"]),
        libSkill("testing-reality-checker", ["risk_analyst"]),
        libSkill("engineering-incident-responder", ["security_lead", "sec_engineer"]),
      ],
      projects: [
        {
          refKey: "security-policy",
          name: "Security Policy",
          description: "Security policies, access control frameworks, and incident response procedures.",
          status: "active",
          leadAgentRef: "security_lead",
        },
        {
          refKey: "threat-model",
          name: "Threat Model",
          description: "Threat assessments, risk registers, and vulnerability tracking.",
          status: "active",
          leadAgentRef: "sec_engineer",
        },
        {
          refKey: "audit-pack",
          name: "Audit Pack",
          description: "Compliance evidence, audit checklists, and certification documentation.",
          status: "active",
          leadAgentRef: "compliance_officer",
        },
      ],
      goals: [
        {
          refKey: "security-baseline",
          name: "Security Baseline",
          description: "Establish comprehensive security controls, policies, and incident response capabilities.",
          default: true,
          projectRefs: ["security-policy", "threat-model"],
        },
        {
          refKey: "compliance-readiness",
          name: "Compliance Readiness",
          description: "Achieve and maintain audit-ready compliance posture for target certifications (SOC2, GDPR, ISO 27001).",
          default: true,
          projectRefs: ["audit-pack", "security-policy"],
        },
      ],
      requiredSecrets: [
        { key: "ANTHROPIC_API_KEY", description: "Anthropic API key for Claude-based agents", providerHint: "anthropic" },
      ],
      locales: zhCN({
        company: { description: "AI 安全与合规团队，用于威胁建模、策略执行、审计准备和监管就绪。" },
        agents: {
          security_lead: { name: "安全主管", capabilities: "制定安全策略，确定风险修复优先级，审核所有安全交付物。协调工程、法务和合规以维护组织安全态势。" },
          sec_engineer: { name: "安全工程师", capabilities: "执行威胁建模、漏洞扫描、渗透测试和安全代码审查。实施安全控制，管理密钥轮换，加固基础设施。" },
          compliance_officer: { name: "法务合规官", capabilities: "确保符合 GDPR、SOC2、HIPAA、ISO 27001 和行业特定法规。起草隐私政策、数据处理协议和合规文档。" },
          risk_analyst: { name: "风险分析师", capabilities: "识别、评估和排序安全风险。维护风险登记册，进行影响分析，基于威胁情报推荐缓解策略。" },
          sec_tech_writer: { name: "技术文档工程师", capabilities: "编写安全政策、事件响应程序、合规证据和审计报告。创建培训材料和安全意识内容。" },
        },
        skills: {
          "engineering-security-engineer": { name: "安全工程" },
          "support-legal-compliance-checker": { name: "法律合规检查" },
          "support-legal-advisor": { name: "法律顾问" },
          "engineering-technical-writer": { name: "技术写作" },
          "testing-reality-checker": { name: "现实检验" },
          "engineering-incident-responder": { name: "事件响应" },
        },
        projects: {
          "Security Policy": { name: "安全策略", description: "安全政策、访问控制框架和事件响应程序。" },
          "Threat Model": { name: "威胁模型", description: "威胁评估、风险登记册和漏洞跟踪。" },
          "Audit Pack": { name: "审计包", description: "合规证据、审计清单和认证文档。" },
        },
        goals: {
          "security-baseline": { name: "安全基线", description: "建立全面的安全控制、策略和事件响应能力。" },
          "compliance-readiness": { name: "合规就绪", description: "达到并维持目标认证（SOC2、GDPR、ISO 27001）的审计就绪合规态势。" },
        },
      }),
    },
  },
];
