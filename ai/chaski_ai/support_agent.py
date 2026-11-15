from .assistant import Assistant


class SupportAgent:
    """Local tool orchestration; supplied context is never operational authority."""

    def __init__(self, assistant=None):
        self.assistant = assistant or Assistant()

    def turn(self, request):
        answer = self.assistant.answer(request)
        order = request.order
        terminal = order is not None and order.status in ("DELIVERED", "CANCELLED", "COMPLETED_UNSUCCESSFUL")
        unreachable = answer["article_id"] == "customer_unreachable" or (
            order is not None and order.incident_category == "CUSTOMER_UNREACHABLE"
        )
        tools = [{
            "name": "consult_order_context",
            "result": {
                "source": "UNVERIFIED_LOCAL_INPUT",
                "status": order.status if order else None,
                "incident_category": order.incident_category if order else None,
                "verified": False,
            },
        }]
        if answer["article_id"] == "safety":
            next_step = "SAFETY_AND_HUMAN_SUPPORT"
            message = answer["answer"]
        elif terminal:
            next_step = "HUMAN_SUPPORT"
            message = "El contexto de prueba indica un pedido finalizado. No lo reabriré ni cambiaré su estado. Puedes consultar el caso con soporte."
        elif unreachable:
            tools.append({
                "name": "consult_incident_protocol",
                "result": {
                    "category": "CUSTOMER_UNREACHABLE",
                    "status": "APPROVED_NOT_OPERATIONAL",
                    "wait_minutes": 10,
                    "required_contact_attempts": 2,
                    "minimum_minutes_between_attempts": 3,
                    "whatsapp_reminder_minute": 8,
                    "product_disposition": None,
                    "automatic_resolution_allowed": False,
                },
            })
            next_step = "HUMAN_SUPPORT"
            message = (
                "Revisa la dirección y el punto del pedido. Tras registrar tu llegada e iniciar la primera llamada, "
                "espera diez minutos y realiza dos intentos, separados al menos tres minutos. "
                "Al minuto ocho, intenta también por WhatsApp. Después solicita ayuda a soporte. "
                "Este laboratorio no puede verificar esos pasos ni autorizar la disposición del producto. "
                "No he contactado al cliente ni cancelado el pedido."
            )
            if order and order.status == "ON_THE_WAY":
                message += " Como ya recogiste el producto, mantén el pedido activo hasta recibir una resolución de soporte."
        else:
            next_step = "HUMAN_SUPPORT" if answer["article_id"] == "unknown" else "GUIDANCE"
            message = answer["answer"]
        return {
            "mode": answer["mode"],
            "model_used": answer["model_used"],
            "article_id": answer["article_id"],
            "answer": message,
            "next_step": next_step,
            "tool_results": tools,
            "actions_executed": [],
            "operational_actions_enabled": False,
            "notice": "Laboratorio local sin autenticación ni Firebase. Las herramientas son consultas locales; no crean tickets, no contactan clientes y no modifican pedidos. No mantiene conversaciones persistentes.",
        }
