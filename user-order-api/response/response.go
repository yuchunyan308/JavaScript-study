package response

import (
	"encoding/json"
	"log"
	"net/http"
)

// Envelope 统一响应封装
type Envelope struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data"`
}

func write(w http.ResponseWriter, httpStatus, code int, message string, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(httpStatus)
	if err := json.NewEncoder(w).Encode(Envelope{Code: code, Message: message, Data: data}); err != nil {
		log.Printf("response encoding error: %v", err)
	}
}

func Success(w http.ResponseWriter, data any) { write(w, http.StatusOK, 200, "success", data) }
func Created(w http.ResponseWriter, data any) { write(w, http.StatusCreated, 201, "created", data) }
func BadRequest(w http.ResponseWriter, msg string) {
	write(w, http.StatusBadRequest, 400, msg, nil)
}
func NotFound(w http.ResponseWriter, msg string) { write(w, http.StatusNotFound, 404, msg, nil) }
func Conflict(w http.ResponseWriter, msg string) { write(w, http.StatusConflict, 409, msg, nil) }

// InternalError 不向客户端暴露内部细节，详情写入服务端日志
func InternalError(w http.ResponseWriter, err error) {
	log.Printf("internal error: %v", err)
	write(w, http.StatusInternalServerError, 500, "internal server error", nil)
}
