# Prisma Schema Fragments Directory

Feature developers must **not** edit `backend/prisma/schema.prisma` directly during parallel development.
Place proposed Prisma model fragments in `<feature>.prisma.md` here for Team Lead (`Amirthavarsshan`) sequential compilation into `schema.prisma` and numbered migrations on `develop`.

Migration order:
1. `#01` Baseline raw-SQL harmonization (`Amirthavarsshan`)
2. `#02` Shared `ai_usage_logs` (`Amirthavarsshan`)
3. `#03` Timetable Optimizer (`Logeshwari`)
4. `#04` Research Workspace (`Adhithi`)
5. `#05` Exam Studio (`Faisal`)
6. `#06` Coding Lab (`Harini`)
7. `#07` AI Academic Copilot (`Varun`)
