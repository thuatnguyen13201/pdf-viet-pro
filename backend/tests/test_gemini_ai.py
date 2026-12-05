from __future__ import annotations

from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.api.v1.ai import get_gemini_provider
from app.main import app
from app.schemas.ai import CitationItem, GeminiPdfAnalysisResponse
from app.services.ai.gemini_provider import (
    GeminiExecutionOutput,
    GeminiProvider,
    GeminiTriageOutput,
)
from tests.conftest import build_minimal_pdf_bytes


class _StubGeminiProvider:
    def analyze_pdf(
        self,
        pdf_bytes: bytes,
        instruction_prompt: str,
        previous_interaction_id: str | None = None,
    ) -> GeminiExecutionOutput:
        return GeminiExecutionOutput(
            analysis=GeminiPdfAnalysisResponse(
                answer_markdown="Đây là bản tóm tắt tiếng Việt thử nghiệm từ trang 1.",
                has_sufficient_info=True,
                detected_language="vi",
                citations=[
                    CitationItem(
                        page_number=1,
                        quote_excerpt="Nội dung trang 1",
                        relevance_score=0.95,
                    )
                ],
            ),
            interaction_id="int_test_001" if not previous_interaction_id else "int_test_002",
            input_tokens=120,
            output_tokens=45,
            total_tokens=165,
            model_used="gemini-4-hydrogen",
        )

    def triage_pdf(self, pdf_bytes: bytes) -> GeminiTriageOutput:
        return GeminiTriageOutput(
            is_scanned_pdf=True,
            is_scanned_confidence=0.91,
            has_dense_tables=True,
            has_dense_tables_confidence=0.87,
            contains_sensitive_info=False,
            contains_sensitive_info_confidence=0.96,
            model_used="gemini-decision-1",
        )


def test_ai_pdf_requires_user_consent(client: TestClient) -> None:
    pdf_bytes = build_minimal_pdf_bytes()
    res = client.post(
        "/api/v1/ai/analyze-pdf",
        files={"file": ("tailieu.pdf", pdf_bytes, "application/pdf")},
        data={"task_type": "summary", "user_consent": "false"},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "AI_CONSENT_REQUIRED"


def test_ai_pdf_rejects_fake_pdf_signature(client: TestClient) -> None:
    res = client.post(
        "/api/v1/ai/analyze-pdf",
        files={"file": ("gia.pdf", b"not-a-real-pdf", "application/pdf")},
        data={"task_type": "summary", "user_consent": "true"},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "INVALID_PDF_SIGNATURE"


def test_ai_pdf_analyze_followup_and_isolation(client: TestClient) -> None:
    app.dependency_overrides[get_gemini_provider] = lambda: _StubGeminiProvider()
    try:
        # Tạo phiên khách A
        guest_a = client.post("/api/v1/auth/guest").json()["data"]["session_token"]
        assert guest_a

        # Xóa cookie để giả lập trình duyệt khác (Khách B)
        client.cookies.clear()
        guest_b = client.post("/api/v1/auth/guest").json()["data"]["session_token"]
        assert guest_b
        assert guest_a != guest_b
        client.cookies.clear()

        pdf_bytes = build_minimal_pdf_bytes()
        analyze_res = client.post(
            "/api/v1/ai/analyze-pdf",
            headers={"X-Guest-Token": guest_a},
            files={"file": ("hopdong.pdf", pdf_bytes, "application/pdf")},
            data={"task_type": "summary", "user_consent": "true"},
        )
        assert analyze_res.status_code == 200
        body = analyze_res.json()["data"]
        convo_id = body["conversation_id"]
        assert body["model_used"] == "gemini-4-hydrogen"
        assert body["page_count"] == 1
        assert body["analysis"]["citations"][0]["page_number"] == 1

        # Khách A hỏi tiếp
        followup_res = client.post(
            f"/api/v1/ai/conversations/{convo_id}/ask",
            headers={"X-Guest-Token": guest_a},
            json={"question": "Điều khoản thanh toán là gì?", "user_consent": True},
        )
        assert followup_res.status_code == 200
        assert followup_res.json()["data"]["interaction_id"] == "int_test_002"

        # Khách B không thể truy cập chéo hội thoại của Khách A
        client.cookies.clear()
        forbidden_res = client.get(
            f"/api/v1/ai/conversations/{convo_id}",
            headers={"X-Guest-Token": guest_b},
        )
        assert forbidden_res.status_code == 403

        # Kiểm tra endpoint triage bằng Gemini Decisions API
        triage_res = client.post(
            "/api/v1/ai/triage-pdf",
            headers={"X-Guest-Token": guest_a},
            files={"file": ("baocao.pdf", pdf_bytes, "application/pdf")},
            data={"user_consent": "true"},
        )
        assert triage_res.status_code == 200
        triage_data = triage_res.json()["data"]
        assert triage_data["is_scanned_pdf"] is True
        assert "ocr-scanned-pdf" in triage_data["recommended_tools"]
        assert "pdf-to-excel" in triage_data["recommended_tools"]
    finally:
        app.dependency_overrides.pop(get_gemini_provider, None)


def test_gemini_provider_calls_interactions_and_embeddings_sdk(monkeypatch) -> None:
    captured_calls: dict[str, dict] = {}

    class _FakeInteractions:
        def create(self, **kwargs):
            captured_calls["interaction"] = kwargs
            return SimpleNamespace(
                id="int_sdk_123",
                output_text=(
                    '{"answer_markdown": "Tóm tắt", "has_sufficient_info": true, '
                    '"detected_language": "vi", "citations": []}'
                ),
                usage=SimpleNamespace(
                    total_input_tokens=50,
                    total_output_tokens=20,
                    total_tokens=70,
                ),
            )

    class _FakeModels:
        def embed_content(self, **kwargs):
            captured_calls["embed"] = kwargs
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1, 0.2, 0.3])])

    class _FakeGenaiClient:
        def __init__(self, **kwargs) -> None:
            self.interactions = _FakeInteractions()
            self.models = _FakeModels()

    from app.services.ai import gemini_provider

    monkeypatch.setattr(gemini_provider.genai, "Client", _FakeGenaiClient)
    provider = GeminiProvider()
    provider.settings = provider.settings.model_copy(
        update={"gemini_api_key": "test-key-only", "gemini_model_chat": "gemini-4-hydrogen"}
    )

    out = provider.analyze_pdf(build_minimal_pdf_bytes(), "Tóm tắt tài liệu")
    assert out.interaction_id == "int_sdk_123"
    assert out.total_tokens == 70
    assert captured_calls["interaction"]["model"] == "gemini-4-hydrogen"
    assert captured_calls["interaction"]["response_format"]["mime_type"] == "application/json"

    vec = provider.embed_text("Xin chào PDF Việt")
    assert vec == [0.1, 0.2, 0.3]
    assert captured_calls["embed"]["model"] == "gemini-embedding-2"
