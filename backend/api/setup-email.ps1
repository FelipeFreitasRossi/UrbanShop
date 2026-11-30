Preciso melhorar:
O icone de Produtos 
Email de confirmação
*Segurança do site*
Site travando
*Sistema de Pagamento*
Melhorar a tela de carregamento




COMO RODAR O PYTHON:
cd C:\Users\User\Desktop\UrbanShop\backend\dashboard
py -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m app.cli configurar
python -m app.cli criar-admin
python -m app.cli exemplos
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
