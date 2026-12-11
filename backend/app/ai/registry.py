"""Single place to choose which model adapters the application uses."""
from .demo_classifier import DemoIntentClassifier
from .demo_llm import DemoConversationalModel
from .demo_ocr import DemoIdOcr

classifier = DemoIntentClassifier()
conversational_model = DemoConversationalModel()
id_ocr = DemoIdOcr()
